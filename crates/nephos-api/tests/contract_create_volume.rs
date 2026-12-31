//! Verify createVolume request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use nephos_api::problem::Violation;
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const POOL: &str = "0195fa62-4820-7000-8000-000000000002";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000004";
const OPERATION: &str = "0195fa62-4820-7000-8000-000000000005";
const NODE: &str = "0195fa62-4820-7000-8000-000000000006";
const WORKLOAD: &str = "0195fa62-4820-7000-8000-000000000007";
const SNAPSHOT: &str = "0195fa62-4820-7000-8000-000000000008";

#[derive(Debug, Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        Ok(value)
    } else {
        Err(D::Error::custom("expected a UUID string"))
    }
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn bounded_string<'de, D: Deserializer<'de>, const MAX: usize>(
    deserializer: D,
) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > MAX {
        return Err(D::Error::custom(format!(
            "expected at most {MAX} characters"
        )));
    }
    Ok(value)
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    bounded_string::<D, 255>(deserializer).map(Some)
}

fn volume_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    bounded_string::<D, 63>(deserializer)
}

fn positive_gib<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    let size = u64::deserialize(deserializer)?;
    if size == 0 {
        return Err(D::Error::custom("expected at least 1 GiB"));
    }
    Ok(size)
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateVolumePath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateVolumeHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateVolumeQuery {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    validate_only: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
struct VolumeCreate {
    #[serde(deserialize_with = "volume_name")]
    name: String,
    #[serde(deserialize_with = "positive_gib")]
    size_gib: u64,
    pool_id: Uuid,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    attach_to_workload_id: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    from_snapshot_id: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    delete_with_workload: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    kind: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Deserialize, Serialize)]
struct Actor {
    name: String,
    kind: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: OperationTarget,
    steps: Vec<Map<String, Value>>,
    created_by: Actor,
    created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateResult {
    operation: Operation,
    resource: Map<String, Value>,
}

#[derive(Debug, Deserialize, Serialize)]
struct NodeFit {
    node: ResourceRef,
    up: bool,
    fits: bool,
}

#[derive(Debug, Deserialize, Serialize)]
struct PlacementCheck {
    fits: bool,
    violations: Vec<Violation>,
    candidate_nodes: Vec<NodeFit>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    chosen_node: Option<Option<ResourceRef>>,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: &Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), *wire);
    fixture
}

fn reject_missing<T: DeserializeOwned>(wire: &Value, required: &[&str]) {
    for field in required {
        let mut missing = wire.clone();
        assert!(missing.as_object_mut().unwrap().remove(*field).is_some());
        assert!(
            serde_json::from_value::<T>(missing).is_err(),
            "missing {field}"
        );
    }
}

fn minimal_volume() -> Value {
    json!({"name": "fixture-volume", "size_gib": 32, "pool_id": POOL})
}

#[test]
fn request_matches_contract() {
    let path: CreateVolumePath = round_trip(&json!({"project": PROJECT}));
    let headers: CreateVolumeHeaders = round_trip(&json!({"Idempotency-Key": KEY}));
    let route = PATH.replace("{project}", &path.project.0);
    let wire = json!({
        "name": "fixture-volume",
        "size_gib": 32,
        "pool_id": POOL,
        "attach_to_workload_id": WORKLOAD,
        "from_snapshot_id": SNAPSHOT,
        "delete_with_workload": false
    });
    let body: VolumeCreate = round_trip(&wire);

    for (query, expected) in [
        (json!({}), None),
        (json!({"validate_only": false}), Some("validate_only=false")),
        (json!({"validate_only": true}), Some("validate_only=true")),
    ] {
        let query: CreateVolumeQuery = round_trip(&query);
        let mut uri = format!("/api/v1{route}");
        if let Some(validate_only) = query.validate_only {
            uri.push_str(&format!("?validate_only={validate_only}"));
        }
        let request = Request::post(uri)
            .header(
                "Idempotency-Key",
                headers.idempotency_key.as_deref().unwrap(),
            )
            .header(header::CONTENT_TYPE, JSON)
            .body(serde_json::to_vec(&body).unwrap())
            .unwrap();

        assert_eq!(request.method(), Method::POST);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/volumes")
        );
        assert_eq!(request.uri().query(), expected);
        assert_eq!(request.headers()["Idempotency-Key"], KEY);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }

    round_trip::<CreateVolumeHeaders>(&json!({}));
    round_trip::<VolumeCreate>(&minimal_volume());
}

#[test]
fn invalid_path_parameters_are_rejected() {
    reject_missing::<CreateVolumePath>(&json!({"project": PROJECT}), &["project"]);
    for invalid in [json!("not-a-uuid"), json!(42), Value::Null] {
        assert!(serde_json::from_value::<CreateVolumePath>(json!({"project": invalid})).is_err());
    }
}

#[test]
fn invalid_requests_are_rejected() {
    let wire = minimal_volume();
    let schema = block(block(CONTRACT, 2, "schemas"), 4, "VolumeCreate");
    assert_eq!(required_fields(schema), ["name", "size_gib", "pool_id"]);
    reject_missing::<VolumeCreate>(&wire, &required_fields(schema));
    for (field, value) in [
        ("name", json!("a".repeat(64))),
        ("size_gib", json!(0)),
        ("size_gib", json!(1.5)),
        ("pool_id", json!("not-a-uuid")),
        ("attach_to_workload_id", json!("not-a-uuid")),
        ("from_snapshot_id", Value::Null),
        ("delete_with_workload", json!("false")),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<VolumeCreate>(invalid).is_err(),
            "invalid {field}"
        );
    }
    assert!(serde_json::from_slice::<VolumeCreate>(b"").is_err());
    for invalid in [json!("x".repeat(256)), Value::Null] {
        assert!(
            serde_json::from_value::<CreateVolumeHeaders>(json!({"Idempotency-Key": invalid}))
                .is_err()
        );
    }
    for invalid in [json!("true"), Value::Null] {
        assert!(
            serde_json::from_value::<CreateVolumeQuery>(json!({"validate_only": invalid})).is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let accepted = json!({
        "operation": {
            "id": OPERATION,
            "kind": "volume.create",
            "state": "queued",
            "target": {"type": "volume", "id": VOLUME},
            "steps": [],
            "created_by": {"name": "fixture-member", "kind": "account"},
            "created_at": "2026-01-02T03:04:05Z"
        },
        "resource": {"id": VOLUME, "name": "fixture-volume", "size_gib": 32}
    });
    let node = json!({"id": NODE, "name": "fixture-node"});
    let placement = json!({
        "fits": true,
        "violations": [],
        "candidate_nodes": [{"node": node, "up": true, "fits": true}],
        "chosen_node": node
    });

    let result: CreateResult = round_trip(&accepted);
    let location = format!("/api/v1/operations/{OPERATION}");
    let response = Response::builder()
        .status(StatusCode::ACCEPTED)
        .header(header::CONTENT_TYPE, JSON)
        .header(
            header::LOCATION,
            format!("/api/v1/operations/{}", result.operation.id.0),
        )
        .body(serde_json::to_vec(&result).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    assert_eq!(response.headers()[header::LOCATION], location);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        accepted
    );

    let check: PlacementCheck = round_trip(&placement);
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&check).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert!(response.headers().get(header::LOCATION).is_none());
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        placement
    );

    let schemas = block(CONTRACT, 2, "schemas");
    let create_required = required_fields(block(schemas, 4, "CreateResult"));
    let placement_required = required_fields(block(schemas, 4, "PlacementCheck"));
    assert_eq!(create_required, ["operation", "resource"]);
    assert_eq!(
        placement_required,
        ["fits", "violations", "candidate_nodes"]
    );
    reject_missing::<CreateResult>(&accepted, &create_required);
    reject_missing::<Operation>(
        &accepted["operation"],
        &required_fields(block(schemas, 4, "Operation")),
    );
    reject_missing::<PlacementCheck>(&placement, &placement_required);
    reject_missing::<NodeFit>(
        &placement["candidate_nodes"][0],
        &required_fields(block(schemas, 4, "NodeFit")),
    );
    assert!(serde_json::from_value::<CreateResult>(placement).is_err());
    assert!(serde_json::from_value::<PlacementCheck>(accepted).is_err());
}

// Read blocks from the generated YAML using its stable indentation.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    let marker = format!("{:indent$}{key}:\n", "");
    let content = source
        .strip_prefix(&marker)
        .or_else(|| {
            source
                .split_once(&format!("\n{marker}"))
                .map(|(_, body)| body)
        })
        .unwrap_or_else(|| panic!("missing OpenAPI block {key}"));
    let prefix = " ".repeat(indent + 2);
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&prefix))
        .map(str::len)
        .sum();
    &content[..len]
}

fn required_fields(schema: &str) -> Vec<&str> {
    schema
        .lines()
        .skip_while(|line| *line != "      required:")
        .skip(1)
        .map_while(|line| line.strip_prefix("      - "))
        .collect()
}

#[test]
fn openapi_declares_create_volume_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: createVolume\n"));
    for extension in ["x-min-role: member", "x-write: true", "x-lro: true"] {
        assert!(
            post.lines()
                .any(|line| line.strip_prefix("      ") == Some(extension))
        );
    }

    let parameters = block(CONTRACT, 2, "parameters");
    for (component, name, location, required, constraints) in [
        (
            "ProjectId",
            "project",
            "path",
            true,
            "        type: string\n        format: uuid\n",
        ),
        (
            "IdempotencyKey",
            "Idempotency-Key",
            "header",
            false,
            "        type: string\n        maxLength: 255\n",
        ),
        (
            "ValidateOnly",
            "validate_only",
            "query",
            false,
            "        type: boolean\n        default: false\n",
        ),
    ] {
        // Match path-item and POST references at their own indentation.
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(reference.as_str()))
                || post
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(reference.as_str())),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        assert!(block(parameter, 6, "schema").starts_with(constraints));
    }

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(block(request, 10, JSON).contains("$ref: '#/components/schemas/VolumeCreate'"));
    let schema = block(block(CONTRACT, 2, "schemas"), 4, "VolumeCreate");
    assert!(
        block(schema, 8, "name").starts_with("          type: string\n          maxLength: 63\n")
    );
    assert!(
        block(schema, 8, "size_gib").starts_with("          type: integer\n          minimum: 1\n")
    );
    for field in ["pool_id", "attach_to_workload_id", "from_snapshot_id"] {
        assert!(
            block(schema, 8, field).starts_with("          type: string\n          format: uuid\n")
        );
    }
    assert!(
        block(schema, 8, "delete_with_workload")
            .starts_with("          type: boolean\n          default: true\n")
    );

    let responses = block(post, 6, "responses");
    let accepted = block(responses, 8, "'202'");
    assert!(block(accepted, 12, JSON).contains("$ref: '#/components/schemas/CreateResult'"));
    assert!(block(accepted, 12, "Location").contains("$ref: '#/components/headers/Location'"));
    let dry_run = block(responses, 8, "'200'");
    assert!(dry_run.contains("description: 'validate_only=true:"));
    assert!(block(dry_run, 12, JSON).contains("$ref: '#/components/schemas/PlacementCheck'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
}
