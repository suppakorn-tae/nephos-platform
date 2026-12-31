//! Verify moveOrb request and response fixtures against the OpenAPI contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/move";
const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const ORB_ID: &str = "0194861d-e520-7500-8000-000000000002";
const NODE_ID: &str = "0194861d-e520-7500-8000-000000000003";
const OPERATION_ID: &str = "0194861d-e520-7500-8000-000000000004";
const KEY: &str = "0194861d-e520-7500-8000-000000000005";
const ETAG: &str = "\"orb-v1\"";
const JSON: &str = "application/json";

#[derive(Debug, Deserialize, Serialize)]
#[serde(transparent)]
struct Uuid(#[serde(deserialize_with = "uuid_string")] String);

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, Serialize)]
struct MoveOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct MoveRequest {
    node_id: Uuid,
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
#[serde(rename_all = "snake_case")]
enum StepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationStep {
    seq: u64,
    name: String,
    state: StepState,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    kind: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

#[derive(Debug, Deserialize, Serialize)]
struct Actor {
    name: String,
    kind: ActorKind,
}

#[derive(Debug, Deserialize, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: OperationTarget,
    steps: Vec<OperationStep>,
    created_by: Actor,
    created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct NodeFit {
    node: ResourceRef,
    up: bool,
    fits: bool,
}

#[derive(Debug, Deserialize, Serialize)]
struct Violation {
    code: String,
    message: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct MovePlan {
    targets: Vec<NodeFit>,
    violations: Vec<Violation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    copy_bytes: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    estimated_downtime_s: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    public_ip_kept: Option<bool>,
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

#[test]
fn request_matches_contract() {
    let path: MoveOrbPath = round_trip(&json!({"project": PROJECT_ID, "orb": ORB_ID}));
    let wire = json!({"node_id": NODE_ID});
    let body: MoveRequest = round_trip(&wire);
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);

    for validate_only in [None, Some(false), Some(true)] {
        let mut uri = format!("/api/v1{route}");
        if let Some(validate_only) = validate_only {
            uri.push_str(&format!("?validate_only={validate_only}"));
        }
        let request = Request::post(uri)
            .header("Idempotency-Key", KEY)
            .header(header::IF_MATCH, ETAG)
            .header(header::CONTENT_TYPE, JSON)
            .body(serde_json::to_vec(&body).unwrap())
            .unwrap();

        assert_eq!(request.method(), Method::POST);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT_ID}/orbs/{ORB_ID}/move")
        );
        assert_eq!(
            request.uri().query(),
            validate_only.map(|flag| if flag {
                "validate_only=true"
            } else {
                "validate_only=false"
            })
        );
        assert_eq!(request.headers()["Idempotency-Key"], KEY);
        assert_eq!(request.headers()[header::IF_MATCH], ETAG);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT_ID, "orb": ORB_ID});
    reject_missing::<MoveOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("not-a-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<MoveOrbPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_request_bodies_are_rejected() {
    let schema = block(block(CONTRACT, 2, "schemas"), 4, "MoveRequest");
    let required = required_fields(schema, 6);
    assert_eq!(required, ["node_id"]);
    reject_missing::<MoveRequest>(&json!({"node_id": NODE_ID}), &required);
    assert!(serde_json::from_slice::<MoveRequest>(b"").is_err());
    for invalid in [json!("not-a-uuid"), json!(42), Value::Null] {
        assert!(serde_json::from_value::<MoveRequest>(json!({"node_id": invalid})).is_err());
    }
}

fn assert_response<T: Serialize>(
    status: StatusCode,
    location: Option<&str>,
    fixture: &T,
    wire: &Value,
) {
    let mut response = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, JSON);
    if let Some(location) = location {
        response = response.header(header::LOCATION, location);
    }
    let response = response.body(serde_json::to_vec(fixture).unwrap()).unwrap();
    assert_eq!(response.status(), status);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        response
            .headers()
            .get(header::LOCATION)
            .map(|value| value.to_str().unwrap()),
        location
    );
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        *wire
    );
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": OPERATION_ID,
        "kind": "orb.move",
        "state": "queued",
        "target": {"type": "orb", "id": ORB_ID},
        "steps": [{"seq": 1, "name": "Stop Orb", "state": "pending"}],
        "created_by": {"name": "fixture-member", "kind": "account"},
        "created_at": "2026-01-02T03:04:05Z"
    });
    let plan = json!({
        "targets": [{"node": {"id": NODE_ID, "name": "fixture-node"}, "up": true, "fits": true}],
        "violations": [],
        "copy_bytes": 1_073_741_824,
        "estimated_downtime_s": 25,
        "public_ip_kept": true
    });
    assert_response(
        StatusCode::ACCEPTED,
        Some(&format!("/api/v1/operations/{OPERATION_ID}")),
        &round_trip::<Operation>(&operation),
        &operation,
    );
    assert_response(StatusCode::OK, None, &round_trip::<MovePlan>(&plan), &plan);

    let schemas = block(CONTRACT, 2, "schemas");
    let operation_schema = block(schemas, 4, "Operation");
    let operation_required = required_fields(operation_schema, 6);
    assert_eq!(
        operation_required.len(),
        operation.as_object().unwrap().len()
    );
    reject_missing::<Operation>(&operation, &operation_required);
    reject_missing::<OperationTarget>(
        &operation["target"],
        &required_fields(block(operation_schema, 8, "target"), 10),
    );
    reject_missing::<OperationStep>(
        &operation["steps"][0],
        &required_fields(block(schemas, 4, "OperationStep"), 6),
    );
    reject_missing::<Actor>(
        &operation["created_by"],
        &required_fields(block(schemas, 4, "Actor"), 6),
    );

    let plan_schema = block(schemas, 4, "MovePlan");
    let plan_required = required_fields(plan_schema, 6);
    assert_eq!(plan_required, ["targets", "violations"]);
    reject_missing::<MovePlan>(&plan, &plan_required);
    assert!(block(plan_schema, 8, "targets").contains("$ref: '#/components/schemas/NodeFit'\n"));
    assert!(
        block(plan_schema, 8, "violations").contains("$ref: '#/components/schemas/Violation'\n")
    );
    for (field, kind) in [
        ("copy_bytes", "integer"),
        ("estimated_downtime_s", "integer"),
        ("public_ip_kept", "boolean"),
    ] {
        assert!(block(plan_schema, 8, field).starts_with(&format!("          type: {kind}\n")));
    }
    reject_missing::<NodeFit>(
        &plan["targets"][0],
        &required_fields(block(schemas, 4, "NodeFit"), 6),
    );
    reject_missing::<ResourceRef>(
        &plan["targets"][0]["node"],
        &required_fields(block(schemas, 4, "Ref"), 6),
    );
    round_trip::<MovePlan>(&json!({"targets": [], "violations": []}));
    assert!(serde_json::from_value::<MovePlan>(operation).is_err());
    assert!(serde_json::from_value::<Operation>(plan).is_err());
}

// Read mappings and their optional indentless lists from the generated YAML.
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
    let nested = " ".repeat(indent + 2);
    let list_item = format!("{:indent$}- ", "");
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&nested) || line.starts_with(&list_item))
        .map(str::len)
        .sum();
    &content[..len]
}

fn required_fields(schema: &str, indent: usize) -> Vec<&str> {
    let item = format!("{:indent$}- ", "");
    block(schema, indent, "required")
        .lines()
        .map(|line| line.strip_prefix(&item).unwrap())
        .collect()
}

#[test]
fn openapi_declares_move_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    for declaration in [
        "operationId: moveOrb",
        "x-min-role: member",
        "x-write: true",
        "x-lro: true",
    ] {
        assert!(
            post.lines()
                .any(|line| line.strip_prefix("      ") == Some(declaration))
        );
    }

    let parameters = block(post, 6, "parameters");
    let components = block(CONTRACT, 2, "parameters");
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
    ] {
        // Path-item parameters apply alongside parameters declared on POST.
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || parameters
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective parameter {name}"
        );
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let schema = block(parameter, 6, "schema");
        assert!(schema.starts_with("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }
    assert!(parameters.contains(concat!(
        "      - name: validate_only\n",
        "        in: query\n",
        "        description: Return the MovePlan only.\n",
        "        schema:\n",
        "          type: boolean\n",
        "          default: false\n",
    )));

    let body = block(post, 6, "requestBody");
    assert!(body.starts_with("        required: true\n"));
    assert!(block(body, 10, JSON).contains("$ref: '#/components/schemas/MoveRequest'\n"));
    let request = block(block(CONTRACT, 2, "schemas"), 4, "MoveRequest");
    assert!(
        block(request, 8, "node_id")
            .starts_with("          type: string\n          format: uuid\n")
    );

    let responses = block(post, 6, "responses");
    let accepted = block(
        responses,
        8,
        &format!("'{}'", StatusCode::ACCEPTED.as_u16()),
    );
    assert!(accepted.contains("$ref: '#/components/responses/Accepted'\n"));
    let accepted = block(block(CONTRACT, 2, "responses"), 4, "Accepted");
    assert!(block(accepted, 8, JSON).contains("$ref: '#/components/schemas/Operation'\n"));
    assert!(block(accepted, 8, "Location").contains("$ref: '#/components/headers/Location'\n"));

    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(ok.contains("description: 'validate_only=true:"));
    assert!(block(ok, 12, JSON).contains("$ref: '#/components/schemas/MovePlan'\n"));
}
