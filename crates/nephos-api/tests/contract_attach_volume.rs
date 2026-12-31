//! Verify attachVolume request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes/{volume}/attach";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000002";
const WORKLOAD: &str = "0195fa62-4820-7000-8000-000000000005";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const JOB: &str = "0195fa62-4820-7000-8000-000000000004";
const ETAG: &str = "\"volume-v1\"";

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

#[derive(Debug, Deserialize, Serialize)]
struct AttachVolumePath {
    project: Uuid,
    volume: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct AttachVolumeHeaders {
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
struct AttachRequest {
    workload_id: Uuid,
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
    let path: AttachVolumePath = round_trip(json!({"project": PROJECT, "volume": VOLUME}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{volume}", &path.volume.0);
    let headers: AttachVolumeHeaders =
        round_trip(json!({"Idempotency-Key": KEY, "If-Match": ETAG}));
    let wire = json!({"workload_id": WORKLOAD});
    let body: AttachRequest = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{route}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/volumes/{VOLUME}/attach")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()[header::IF_MATCH], ETAG);
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<AttachVolumeHeaders>(json!({}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "volume": VOLUME});
    reject_missing::<AttachVolumePath>(&path, &["project", "volume"]);
    for field in ["project", "volume"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<AttachVolumePath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<AttachRequest>(
        &json!({"workload_id": WORKLOAD}),
        &required_fields(schema("AttachRequest"), 6),
    );
    assert!(serde_json::from_slice::<AttachRequest>(b"").is_err());
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        let invalid = json!({"workload_id": value});
        assert!(
            serde_json::from_value::<AttachRequest>(invalid.clone()).is_err(),
            "invalid attach body {invalid}"
        );
    }
    assert!(
        serde_json::from_value::<AttachVolumeHeaders>(json!({"Idempotency-Key": "x".repeat(256)}))
            .is_err()
    );
    assert!(serde_json::from_value::<AttachVolumeHeaders>(json!({"If-Match": 42})).is_err());
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": JOB,
        "kind": "volume.attach",
        "state": "queued",
        "target": {"type": "volume", "id": VOLUME},
        "steps": [{"seq": 1, "name": "Attach synthetic volume", "state": "pending"}],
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
fn openapi_declares_attach_volume_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: attachVolume\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(post.contains("      x-lro: true\n"));

    let components = block(CONTRACT, 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let post_parameters = optional_block(post, 6, "parameters").unwrap_or_default();
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("VolumeId", "volume", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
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
    assert!(block(request, 10, JSON).contains("$ref: '#/components/schemas/AttachRequest'"));
    let attach = schema("AttachRequest");
    assert_eq!(required_fields(attach, 6), ["workload_id"]);
    assert!(
        block(attach, 8, "workload_id")
            .starts_with("          type: string\n          format: uuid\n")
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
