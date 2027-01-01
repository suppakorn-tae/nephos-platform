//! Verify testBackupDestination request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/backup-destinations/test";
const JSON: &str = "application/json";
const CANDIDATE: &str = "0195fa62-4820-7000-8000-000000000002";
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
struct TestBackupDestinationHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum DestinationKind {
    Nfs4,
    Smb3,
    Usb,
    Path,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct DestinationInput {
    #[serde(deserialize_with = "nonempty")]
    name: String,
    kind: DestinationKind,
    #[serde(deserialize_with = "nonempty")]
    source: String,
    external: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    directory: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    executor_id: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    mount_identity: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    username: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    password: Option<String>,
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

fn nonempty<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("expected a nonempty string"));
    }
    Ok(value)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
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

fn destination_input() -> Value {
    json!({
        "name": "fixture-backup",
        "kind": "nfs4",
        "source": "backup.example.test:/export",
        "directory": "nephos",
        "external": true
    })
}

#[test]
fn request_matches_contract() {
    let wire = destination_input();
    let headers: TestBackupDestinationHeaders = round_trip(json!({"Idempotency-Key": KEY}));
    let body: DestinationInput = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{PATH}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        "/api/v1/admin/backup-destinations/test"
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<TestBackupDestinationHeaders>(json!({}));
    round_trip::<TestBackupDestinationHeaders>(json!({"Idempotency-Key": "x".repeat(255)}));
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!("x".repeat(256)), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<TestBackupDestinationHeaders>(
                json!({"Idempotency-Key": value})
            )
            .is_err(),
            "invalid Idempotency-Key {value}"
        );
    }

    let wire = destination_input();
    reject_missing::<DestinationInput>(&wire, &required_fields(schema("DestinationInput"), 6));
    assert!(serde_json::from_slice::<DestinationInput>(b"").is_err());
    assert!(serde_json::from_value::<DestinationInput>(Value::Null).is_err());
    for (field, value) in [
        ("name", json!("")),
        ("kind", json!("unsupported")),
        ("source", json!("")),
        ("external", json!("true")),
        ("executor_id", json!("bad-uuid")),
        ("mount_identity", Value::Null),
        ("id", json!(CANDIDATE)),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<DestinationInput>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": JOB,
        "kind": "backup_destination.test",
        "state": "queued",
        "target": {"type": "backup_destination", "id": CANDIDATE},
        "steps": [{"seq": 1, "name": "Probe the backup destination", "state": "pending"}],
        "created_by": {"name": "fixture-admin", "kind": "account"},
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
    block(
        block(block(CONTRACT, 0, "components"), 2, "schemas"),
        4,
        name,
    )
}

fn required_fields(source: &str, indent: usize) -> Vec<&str> {
    let item = format!("{:indent$}- ", "");
    block(source, indent, "required")
        .lines()
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_test_backup_destination_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: testBackupDestination\n"));
    assert!(post.contains("      x-min-role: admin\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(post.contains("      x-lro: true\n"));

    assert!(optional_block(path, 4, "parameters").is_none());
    assert_eq!(
        block(post, 6, "parameters").trim(),
        "- $ref: '#/components/parameters/IdempotencyKey'"
    );
    let components = block(CONTRACT, 0, "components");
    let parameter = block(block(components, 2, "parameters"), 4, "IdempotencyKey");
    assert!(parameter.starts_with("      name: Idempotency-Key\n      in: header\n"));
    assert!(!parameter.contains("      required: true\n"));
    let parameter_schema = block(parameter, 6, "schema");
    assert!(parameter_schema.contains("        type: string\n"));
    assert!(parameter_schema.contains("        maxLength: 255\n"));

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(
        block(block(request, 8, "content"), 10, JSON)
            .contains("$ref: '#/components/schemas/DestinationInput'")
    );
    let input = schema("DestinationInput");
    assert_eq!(
        required_fields(input, 6),
        ["name", "kind", "source", "external"]
    );
    assert!(input.contains("      additionalProperties: false\n"));

    let responses = block(post, 6, "responses");
    let accepted = block(
        responses,
        8,
        &format!("'{}'", StatusCode::ACCEPTED.as_u16()),
    );
    assert!(accepted.contains("$ref: '#/components/responses/Accepted'"));
    let accepted = block(block(components, 2, "responses"), 4, "Accepted");
    let content = block(accepted, 6, "content");
    assert!(block(content, 8, JSON).contains("$ref: '#/components/schemas/Operation'"));
    let headers = block(accepted, 6, "headers");
    assert!(block(headers, 8, "Location").contains("$ref: '#/components/headers/Location'"));
}
