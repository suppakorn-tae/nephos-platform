//! Verify stopOrb request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, StatusCode};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const JOB: &str = "0195fa62-4820-7000-8000-000000000004";
const ETAG: &str = "\"orb-v1\"";
const PATH: &str = "/projects/{project}/orbs/{orb}/stop";
const OPERATION_REQUIRED: &[&str] = &[
    "id",
    "kind",
    "state",
    "target",
    "steps",
    "created_by",
    "created_at",
];
const TARGET_REQUIRED: &[&str] = &["type", "id"];
const ACTOR_REQUIRED: &[&str] = &["name", "kind"];
const STEP_REQUIRED: &[&str] = &["seq", "name", "state"];

#[derive(Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

fn uuid<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let value = String::deserialize(d)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups
            .iter()
            .zip([8, 4, 4, 4, 12])
            .all(|(group, len)| group.len() == len && group.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(D::Error::custom("expected UUID"));
    }
    Ok(value)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(d)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn timeout<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u16>, D::Error> {
    let value = u16::deserialize(d)?;
    if value > 3600 {
        return Err(D::Error::custom("timeout_s must be between 0 and 3600"));
    }
    Ok(Some(value))
}

#[derive(Deserialize, Serialize)]
struct Path {
    project: Uuid,
    orb: Uuid,
}

#[derive(Deserialize, Serialize)]
struct Headers {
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

#[derive(Deserialize, Serialize)]
struct StopRequest {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    force: Option<bool>,
    #[serde(
        default,
        deserialize_with = "timeout",
        skip_serializing_if = "Option::is_none"
    )]
    timeout_s: Option<u16>,
}

#[derive(Deserialize, Serialize)]
struct Request {
    path: Path,
    headers: Headers,
    body: StopRequest,
}

#[derive(Deserialize, Serialize)]
struct Target {
    #[serde(rename = "type")]
    kind: String,
    id: Uuid,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

#[derive(Deserialize, Serialize)]
struct Actor {
    name: String,
    kind: ActorKind,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum StepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

#[derive(Deserialize, Serialize)]
struct OperationStep {
    seq: NonZeroU64,
    name: String,
    state: StepState,
}

#[derive(Deserialize, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: Target,
    steps: Vec<OperationStep>,
    created_by: Actor,
    created_at: String,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture = serde_json::from_value::<T>(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), wire);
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

fn request_json() -> Value {
    json!({
        "path": {"project": PROJECT, "orb": ORB},
        "headers": {"Idempotency-Key": KEY, "If-Match": ETAG},
        "body": {"force": false, "timeout_s": 60}
    })
}

#[test]
fn request_matches_contract() {
    let request = round_trip::<Request>(request_json());
    let method = Method::POST;
    let uri = format!(
        "/api/v1{}",
        PATH.replace("{project}", &request.path.project.0)
            .replace("{orb}", &request.path.orb.0)
    );
    let http = axum::http::Request::builder()
        .method(method)
        .uri(uri)
        .header("Idempotency-Key", request.headers.idempotency_key.unwrap())
        .header("If-Match", request.headers.if_match.unwrap())
        .header("Content-Type", "application/json")
        .body(serde_json::to_vec(&request.body).unwrap())
        .unwrap();
    assert_eq!(http.method(), Method::POST);
    assert_eq!(
        http.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/stop")
    );
    assert_eq!(http.headers()["Idempotency-Key"], KEY);
    assert_eq!(http.headers()["If-Match"], ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(http.body()).unwrap(),
        request_json()["body"]
    );

    round_trip::<Headers>(json!({}));
    round_trip::<Headers>(json!({"Idempotency-Key": "x".repeat(255)}));
    round_trip::<StopRequest>(json!({}));
    round_trip::<StopRequest>(json!({"force": true}));
    for timeout_s in [0, 3600] {
        round_trip::<StopRequest>(json!({"timeout_s": timeout_s}));
    }
}

#[test]
fn invalid_requests_are_rejected() {
    let request = request_json();
    reject_missing::<Request>(&request, &["body"]);
    reject_missing::<Path>(&request["path"], &["project", "orb"]);
    for field in ["project", "orb"] {
        let mut invalid = request.clone();
        invalid["path"][field] = json!("not-a-uuid");
        assert!(
            serde_json::from_value::<Request>(invalid).is_err(),
            "invalid {field}"
        );
    }
    for body in [
        Value::Null,
        json!({"force": "true"}),
        json!({"force": null}),
        json!({"timeout_s": null}),
        json!({"timeout_s": -1}),
        json!({"timeout_s": 3601}),
        json!({"timeout_s": 1.5}),
    ] {
        let mut invalid = request.clone();
        invalid["body"] = body;
        assert!(
            serde_json::from_value::<Request>(invalid.clone()).is_err(),
            "{invalid}"
        );
    }
    for headers in [
        json!({"Idempotency-Key": "x".repeat(256)}),
        json!({"Idempotency-Key": null}),
        json!({"If-Match": 42}),
        json!({"If-Match": null}),
    ] {
        assert!(
            serde_json::from_value::<Headers>(headers.clone()).is_err(),
            "{headers}"
        );
    }
}

#[test]
fn accepted_response_matches_operation() {
    let wire = json!({
        "id": JOB,
        "kind": "orb.stop",
        "state": "queued",
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Stop Orb", "state": "pending"}],
        "created_by": {"name": "fixture-member", "kind": "account"},
        "created_at": "2026-01-01T00:00:00Z"
    });
    let operation = round_trip::<Operation>(wire.clone());
    let response = axum::http::Response::builder()
        .status(StatusCode::ACCEPTED)
        .header("Location", format!("/api/v1/operations/{JOB}"))
        .header("Content-Type", "application/json")
        .body(serde_json::to_vec(&operation).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    assert_eq!(
        response.headers()["Location"],
        format!("/api/v1/operations/{JOB}")
    );
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );
    reject_missing::<Operation>(&wire, OPERATION_REQUIRED);
    reject_missing::<Target>(&wire["target"], TARGET_REQUIRED);
    reject_missing::<Actor>(&wire["created_by"], ACTOR_REQUIRED);
    reject_missing::<OperationStep>(&wire["steps"][0], STEP_REQUIRED);
}

fn block<'a>(document: &'a str, heading: &str, indent: usize) -> &'a str {
    let heading = format!("{heading}:\n");
    let body = document
        .strip_prefix(&heading)
        .or_else(|| {
            document
                .split_once(&format!("\n{heading}"))
                .map(|(_, body)| body)
        })
        .unwrap();
    let padding = " ".repeat(indent + 1);
    let end = body
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&padding))
        .map(str::len)
        .sum();
    &body[..end]
}

fn required_fields(schema: &str, indent: usize) -> Vec<&str> {
    let heading = format!("{}required:", " ".repeat(indent));
    let item = format!("{}- ", " ".repeat(indent));
    schema
        .lines()
        .skip_while(|line| *line != heading)
        .skip(1)
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

fn parameter_refs(block: &str, indent: usize) -> impl Iterator<Item = &str> {
    let heading = format!("{}parameters:", " ".repeat(indent));
    let item = format!("{}- ", " ".repeat(indent));
    block
        .lines()
        .skip_while(move |line| *line != heading)
        .skip(1)
        .map_while(move |line| line.strip_prefix(&item))
}

#[test]
fn openapi_declares_stop_orb_contract() {
    let contract = include_str!("../../../api/nephos-api.yaml");
    assert!(contract.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(contract, &format!("  {PATH}"), 2);
    let post = block(path, "    post", 4);
    assert!(post.contains("      operationId: stopOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));
    let parameters: Vec<_> = parameter_refs(path, 4)
        .chain(parameter_refs(post, 6))
        .collect();
    let definitions = block(contract, "  parameters", 2);
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
    ] {
        assert!(
            parameters.contains(&format!("$ref: '#/components/parameters/{component}'").as_str())
        );
        let definition = block(definitions, &format!("    {component}"), 4);
        assert!(definition.contains(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(definition.contains("      required: true\n"), required);
        let schema = block(definition, "      schema", 6);
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
        if component == "IdempotencyKey" {
            assert!(schema.contains("        maxLength: 255\n"));
        }
    }
    let body = block(post, "      requestBody", 6);
    assert!(body.contains("        required: true\n"));
    assert!(body.contains("          application/json:\n            schema:\n              $ref: '#/components/schemas/StopRequest'\n"));

    let responses = block(post, "      responses", 6);
    let accepted = block(
        responses,
        &format!("        '{}'", StatusCode::ACCEPTED.as_u16()),
        8,
    );
    assert_eq!(
        accepted,
        "          $ref: '#/components/responses/Accepted'\n"
    );
    let responses = block(contract, "  responses", 2);
    let accepted = block(responses, "    Accepted", 4);
    assert!(
        accepted.contains("        Location:\n          $ref: '#/components/headers/Location'\n")
    );
    assert!(accepted.contains("        application/json:\n          schema:\n            $ref: '#/components/schemas/Operation'\n"));

    let schemas = block(contract, "  schemas", 2);
    let stop = block(schemas, "    StopRequest", 4);
    assert!(required_fields(stop, 6).is_empty());
    let force = block(stop, "        force", 8);
    assert!(force.contains("          type: boolean\n"));
    assert!(force.contains("          default: false\n"));
    let timeout = block(stop, "        timeout_s", 8);
    assert!(timeout.contains("          type: integer\n"));
    assert!(
        timeout.contains("          default: 120\n          minimum: 0\n          maximum: 3600\n")
    );
    let operation = block(schemas, "    Operation", 4);
    assert_eq!(required_fields(operation, 6), OPERATION_REQUIRED);
    assert_eq!(
        required_fields(block(operation, "        target", 8), 10),
        TARGET_REQUIRED
    );
    assert_eq!(
        required_fields(block(schemas, "    Actor", 4), 6),
        ACTOR_REQUIRED
    );
    assert_eq!(
        required_fields(block(schemas, "    OperationStep", 4), 6),
        STEP_REQUIRED
    );
}
