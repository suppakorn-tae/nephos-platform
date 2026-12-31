//! Verify takeOrbSnapshot request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/snapshots";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000005";
const NAME: &str = "fixture-snapshot";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const JOB: &str = "0195fa62-4820-7000-8000-000000000004";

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

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

#[derive(Debug, Deserialize, Serialize)]
struct TakeOrbSnapshotPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct TakeOrbSnapshotHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct TakeSnapshotRequest {
    #[serde(deserialize_with = "snapshot_name")]
    name: String,
    #[serde(
        default,
        deserialize_with = "volume_ids",
        skip_serializing_if = "Option::is_none"
    )]
    volume_ids: Option<Vec<Uuid>>,
}

fn volume_ids<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Vec<Uuid>>, D::Error> {
    Vec::deserialize(deserializer).map(Some)
}

fn snapshot_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let name = String::deserialize(deserializer)?;
    if name.chars().count() > 63 {
        return Err(D::Error::custom("snapshot name exceeds 63 characters"));
    }
    Ok(name)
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
    let path: TakeOrbSnapshotPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    let headers: TakeOrbSnapshotHeaders = round_trip(json!({"Idempotency-Key": KEY}));
    let wire = json!({"name": NAME, "volume_ids": [VOLUME]});
    let body: TakeSnapshotRequest = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{route}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/snapshots")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<TakeOrbSnapshotHeaders>(json!({}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<TakeOrbSnapshotPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<TakeOrbSnapshotPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    let request_schema = schema("TakeSnapshotRequest");
    reject_missing::<TakeSnapshotRequest>(
        &json!({"name": NAME}),
        &required_fields(request_schema, 6),
    );
    round_trip::<TakeSnapshotRequest>(json!({"name": "x".repeat(63)}));
    assert!(serde_json::from_slice::<TakeSnapshotRequest>(b"").is_err());
    for value in [json!("x".repeat(64)), json!(42), Value::Null] {
        let invalid = json!({"name": value});
        assert!(
            serde_json::from_value::<TakeSnapshotRequest>(invalid.clone()).is_err(),
            "invalid snapshot body {invalid}"
        );
    }
    for value in [json!(["bad-uuid"]), json!(VOLUME), Value::Null] {
        let invalid = json!({"name": NAME, "volume_ids": value});
        assert!(
            serde_json::from_value::<TakeSnapshotRequest>(invalid.clone()).is_err(),
            "invalid snapshot body {invalid}"
        );
    }
    assert!(
        serde_json::from_value::<TakeOrbSnapshotHeaders>(
            json!({"Idempotency-Key": "x".repeat(256)})
        )
        .is_err()
    );
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": JOB,
        "kind": "orb.snapshot",
        "state": "queued",
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Snapshot selected Orb disks", "state": "pending"}],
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
}

// Read blocks from the generated YAML using its stable indentation, including
// sequence items aligned with the key that owns them.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    optional_block(source, indent, key).unwrap_or_else(|| panic!("missing OpenAPI block {key}"))
}

fn optional_block<'a>(source: &'a str, indent: usize, key: &str) -> Option<&'a str> {
    let marker = format!("{:indent$}{key}:\n", "");
    let content = source.strip_prefix(&marker).or_else(|| {
        source
            .split_once(&format!("\n{marker}"))
            .map(|(_, body)| body)
    })?;
    let child = " ".repeat(indent + 2);
    let item = format!("{:indent$}- ", "");
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&child) || line.starts_with(&item))
        .map(str::len)
        .sum();
    Some(&content[..len])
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
fn openapi_declares_take_orb_snapshot_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: takeOrbSnapshot\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(post.contains("      x-lro: true\n"));

    let components = block(CONTRACT, 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let post_parameters = optional_block(post, 6, "parameters").unwrap_or_default();
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to POST along with its own parameters.
        assert!(
            path_parameters
                .lines()
                .chain(post_parameters.lines())
                .any(|line| line.trim_start() == reference),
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

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let content = block(request, 8, "content");
    assert!(
        block(block(content, 10, JSON), 12, "schema")
            .contains("$ref: '#/components/schemas/TakeSnapshotRequest'")
    );
    let request_schema = schema("TakeSnapshotRequest");
    assert!(request_schema.starts_with("      type: object\n"));
    assert_eq!(required_fields(request_schema, 6), ["name"]);
    let properties = block(request_schema, 6, "properties");
    assert!(
        block(properties, 8, "name")
            .starts_with("          type: string\n          maxLength: 63\n")
    );
    let volume_ids = block(properties, 8, "volume_ids");
    assert!(volume_ids.starts_with("          type: array\n"));
    assert!(
        block(volume_ids, 10, "items")
            .starts_with("            type: string\n            format: uuid\n")
    );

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
}
