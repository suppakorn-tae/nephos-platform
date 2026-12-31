//! Verify resizeOrb request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/resize";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const SIZE: &str = "0195fa62-4820-7000-8000-000000000003";
const NODE: &str = "0195fa62-4820-7000-8000-000000000004";
const KEY: &str = "0195fa62-4820-7000-8000-000000000005";
const JOB: &str = "0195fa62-4820-7000-8000-000000000006";
const ETAG: &str = "\"orb-v1\"";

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

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

fn whole_vcpus<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if !(1_000..=256_000).contains(&value) || !value.is_multiple_of(1_000) {
        return Err(D::Error::custom("expected 1 to 256 whole vCPUs"));
    }
    Ok(value)
}

fn ram_mib<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if value < 128 {
        return Err(D::Error::custom("ram_mib must be at least 128"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, Serialize)]
struct ResizeOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResizeOrbQuery {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    validate_only: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResizeOrbHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(untagged, deny_unknown_fields)]
enum OrbSizeChoice {
    Catalog {
        size_id: Uuid,
    },
    Custom {
        #[serde(deserialize_with = "whole_vcpus")]
        millivcpu: u32,
        #[serde(deserialize_with = "ram_mib")]
        ram_mib: i64,
    },
}

#[derive(Debug, Deserialize, Serialize)]
struct ResizeRequest {
    size: OrbSizeChoice,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    allow_restart: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    allow_cold_move: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    target_node_id: Option<Uuid>,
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
#[serde(rename_all = "snake_case")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    resource_type: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationStep {
    seq: NonZeroU64,
    name: String,
    state: StepState,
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
struct Actor {
    name: String,
    kind: ActorKind,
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
struct ResizePlan {
    mode: ResizeMode,
    violations: Vec<Violation>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ResizeMode {
    Live,
    Restart,
    StopRequired,
    ColdMove,
    Refused,
}

#[derive(Debug, Deserialize, Serialize)]
struct Violation {
    code: String,
    message: String,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), wire);
    fixture
}

fn reject_missing<T: DeserializeOwned>(wire: &Value, required: &[&str]) {
    assert!(!required.is_empty());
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
    let path: ResizeOrbPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    for (query, expected_query, wire) in [
        (
            json!({}),
            None,
            json!({
                "size": {"size_id": SIZE},
                "allow_restart": true,
                "allow_cold_move": true,
                "target_node_id": NODE
            }),
        ),
        (
            json!({"validate_only": true}),
            Some("validate_only=true"),
            json!({"size": {"millivcpu": 4_000, "ram_mib": 8_192}}),
        ),
    ] {
        let query: ResizeOrbQuery = round_trip(query);
        let headers: ResizeOrbHeaders =
            round_trip(json!({"Idempotency-Key": KEY, "If-Match": ETAG}));
        let body: ResizeRequest = round_trip(wire.clone());
        let mut uri = format!("/api/v1{route}");
        if let Some(validate_only) = query.validate_only {
            uri.push_str(&format!("?validate_only={validate_only}"));
        }
        let request = Request::post(uri)
            .header("Idempotency-Key", headers.idempotency_key.unwrap())
            .header(header::IF_MATCH, headers.if_match.unwrap())
            .header(header::CONTENT_TYPE, JSON)
            .body(serde_json::to_vec(&body).unwrap())
            .unwrap();

        assert_eq!(request.method(), Method::POST);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/resize")
        );
        assert_eq!(request.uri().query(), expected_query);
        assert_eq!(request.headers()["Idempotency-Key"], KEY);
        assert_eq!(request.headers()[header::IF_MATCH], ETAG);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }

    round_trip::<ResizeOrbHeaders>(json!({}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<ResizeOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<ResizeOrbPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<ResizeRequest>(
        &json!({"size": {"size_id": SIZE}}),
        &required_fields(schema("ResizeRequest"), 6),
    );
    assert!(serde_json::from_slice::<ResizeRequest>(b"").is_err());
    for invalid in [
        json!({"size": null}),
        json!({"size": {"size_id": SIZE, "millivcpu": 4_000, "ram_mib": 8_192}}),
        json!({"size": {"millivcpu": 4_000}}),
        json!({"size": {"millivcpu": 1_500, "ram_mib": 8_192}}),
        json!({"size": {"millivcpu": 257_000, "ram_mib": 8_192}}),
        json!({"size": {"millivcpu": 4_000, "ram_mib": 127}}),
        json!({"size": {"size_id": SIZE}, "allow_restart": null}),
        json!({"size": {"size_id": SIZE}, "allow_cold_move": "true"}),
        json!({"size": {"size_id": SIZE}, "target_node_id": "bad-uuid"}),
    ] {
        assert!(
            serde_json::from_value::<ResizeRequest>(invalid.clone()).is_err(),
            "invalid resize body {invalid}"
        );
    }
    assert!(serde_json::from_value::<ResizeOrbQuery>(json!({"validate_only": "true"})).is_err());
    assert!(
        serde_json::from_value::<ResizeOrbHeaders>(json!({"Idempotency-Key": "x".repeat(256)}))
            .is_err()
    );
    assert!(serde_json::from_value::<ResizeOrbHeaders>(json!({"If-Match": 42})).is_err());
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": JOB,
        "kind": "orb.resize",
        "state": "queued",
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Resize synthetic Orb", "state": "pending"}],
        "created_by": {"name": "fixture-member", "kind": "account"},
        "created_at": "2026-01-02T03:04:05Z"
    });
    let accepted = Response::builder()
        .status(StatusCode::ACCEPTED)
        .header(header::CONTENT_TYPE, JSON)
        .header(header::LOCATION, format!("/api/v1/operations/{JOB}"))
        .body(serde_json::to_vec(&round_trip::<Operation>(operation.clone())).unwrap())
        .unwrap();
    assert_eq!(accepted.status(), StatusCode::ACCEPTED);
    assert_eq!(
        accepted.headers()[header::LOCATION],
        format!("/api/v1/operations/{JOB}")
    );
    assert_eq!(accepted.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(accepted.body()).unwrap(),
        operation
    );
    reject_missing::<Operation>(&operation, &required_fields(schema("Operation"), 6));
    reject_missing::<OperationTarget>(
        &operation["target"],
        &required_fields(block(schema("Operation"), 8, "target"), 10),
    );
    reject_missing::<OperationStep>(
        &operation["steps"][0],
        &required_fields(schema("OperationStep"), 6),
    );
    reject_missing::<Actor>(
        &operation["created_by"],
        &required_fields(schema("Actor"), 6),
    );

    let plan = json!({
        "mode": "stop_required",
        "violations": [{"code": "RESIZE_NEEDS_STOP", "message": "Stop the Orb before shrinking."}]
    });
    let ok = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<ResizePlan>(plan.clone())).unwrap())
        .unwrap();
    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(ok.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(serde_json::from_slice::<Value>(ok.body()).unwrap(), plan);
    reject_missing::<ResizePlan>(&plan, &required_fields(schema("ResizePlan"), 6));
    reject_missing::<Violation>(
        &plan["violations"][0],
        &required_fields(schema("Violation"), 6),
    );
    assert!(serde_json::from_value::<ResizePlan>(operation).is_err());
    assert!(serde_json::from_value::<Operation>(plan).is_err());
}

// Read blocks from the generated YAML using its stable indentation, including
// sequence items aligned with the key that owns them.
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
    let child = " ".repeat(indent + 2);
    let item = format!("{:indent$}- ", "");
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&child) || line.starts_with(&item))
        .map(str::len)
        .sum();
    &content[..len]
}

fn schema(name: &str) -> &'static str {
    block(block(CONTRACT, 2, "schemas"), 4, name)
}

fn required_fields(source: &str, indent: usize) -> Vec<&str> {
    let item = format!("{:indent$}- ", "");
    block(source, indent, "required")
        .lines()
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_resize_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: resizeOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(post.contains("      x-lro: true\n"));

    let components = block(CONTRACT, 2, "parameters");
    let post_parameters = block(post, 6, "parameters");
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to POST along with its own parameters.
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || post_parameters
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective parameter {name}"
        );
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let parameter_schema = block(parameter, 6, "schema");
        assert!(parameter_schema.contains("        type: string\n"));
        if location == "path" {
            assert!(parameter_schema.contains("        format: uuid\n"));
        }
        if component == "IdempotencyKey" {
            assert!(parameter_schema.contains("        maxLength: 255\n"));
        }
    }
    assert!(post_parameters.contains(concat!(
        "      - name: validate_only\n",
        "        in: query\n",
        "        description: Return the ResizePlan only.\n",
        "        schema:\n",
        "          type: boolean\n",
        "          default: false\n",
    )));

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(block(request, 10, JSON).contains("$ref: '#/components/schemas/ResizeRequest'"));
    let resize = schema("ResizeRequest");
    assert_eq!(required_fields(resize, 6), ["size"]);
    assert!(block(resize, 8, "size").contains("$ref: '#/components/schemas/OrbSizeChoice'"));
    for flag in ["allow_restart", "allow_cold_move"] {
        let property = block(resize, 8, flag);
        assert!(property.contains("          type: boolean\n"));
        assert!(property.contains("          default: false\n"));
    }
    assert!(
        block(resize, 8, "target_node_id")
            .starts_with("          type: string\n          format: uuid\n")
    );
    assert!(schema("OrbSizeChoice").contains("$ref: '#/components/schemas/SizeChoice'"));
    assert!(schema("OrbSizeChoice").contains("multipleOf: 1000\n"));
    assert!(block(schema("SizeChoice"), 8, "millivcpu").contains("maximum: 256000\n"));
    assert!(block(schema("SizeChoice"), 8, "ram_mib").contains("minimum: 128\n"));

    let responses = block(post, 6, "responses");
    let accepted = block(
        responses,
        8,
        &format!("'{}'", StatusCode::ACCEPTED.as_u16()),
    );
    assert!(accepted.contains("$ref: '#/components/responses/Accepted'"));
    let accepted = block(block(CONTRACT, 2, "responses"), 4, "Accepted");
    assert!(block(accepted, 8, JSON).contains("$ref: '#/components/schemas/Operation'"));
    assert!(block(accepted, 8, "Location").contains("$ref: '#/components/headers/Location'"));

    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(ok.contains("description: 'validate_only=true: the plan.'\n"));
    assert!(block(ok, 12, JSON).contains("$ref: '#/components/schemas/ResizePlan'"));
    let plan = schema("ResizePlan");
    assert_eq!(required_fields(plan, 6), ["mode", "violations"]);
    assert!(block(plan, 8, "mode").contains("          - stop_required\n"));
    assert!(block(plan, 8, "violations").contains("$ref: '#/components/schemas/Violation'"));
    assert!(schema("ErrorCode").contains("      - RESIZE_NEEDS_STOP\n"));
}
