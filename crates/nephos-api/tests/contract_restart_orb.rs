//! Verify restartOrb request and response fixtures against the OpenAPI contract.

use axum::http::{Method, StatusCode};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const OPENAPI: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/restart";
const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const ORB_ID: &str = "0194861d-e520-7500-8000-000000000002";
const OPERATION_ID: &str = "0194861d-e520-7500-8000-000000000003";
const KEY: &str = "0194861d-e520-7500-8000-000000000004";
const ETAG: &str = "\"orb-v1\"";
const MAX_TIMEOUT_S: u16 = 3600;
const MAX_KEY_LENGTH: usize = 255;

struct RestartOrbRequest {
    method: Method,
    path: RestartOrbPath,
    headers: RestartOrbHeaders,
    body: StopRequest,
}

#[derive(Debug, Deserialize, Serialize)]
struct RestartOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(transparent)]
struct Uuid(#[serde(deserialize_with = "uuid_string")] String);

fn uuid_string<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let value = String::deserialize(d)?;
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

// Optional parameters and properties reject explicit null.
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(d)?;
    if key.chars().count() > MAX_KEY_LENGTH {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

fn timeout<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u16>, D::Error> {
    let seconds = u16::deserialize(d)?;
    if seconds > MAX_TIMEOUT_S {
        return Err(D::Error::custom("timeout_s exceeds 3600 seconds"));
    }
    Ok(Some(seconds))
}

#[derive(Debug, Deserialize, Serialize)]
struct RestartOrbHeaders {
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
#[serde(rename_all = "snake_case")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    kind: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationStep {
    seq: u64,
    name: String,
    state: StepState,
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

// Slice an entry from the generated YAML at its indentation level.
fn block<'a>(document: &'a str, heading: &str) -> &'a str {
    let content = document
        .strip_prefix(&format!("{heading}\n"))
        .or_else(|| {
            document
                .split_once(&format!("\n{heading}\n"))
                .map(|(_, tail)| tail)
        })
        .unwrap_or_else(|| panic!("missing OpenAPI entry {heading}"));
    let indent = heading.len() - heading.trim_start().len();
    let end = content
        .split_inclusive('\n')
        .take_while(|line| {
            let trimmed = line.trim_start();
            let depth = line.len() - trimmed.len();
            trimmed.is_empty() || depth > indent || (depth == indent && trimmed.starts_with("- "))
        })
        .map(str::len)
        .sum::<usize>();
    &content[..end]
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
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

#[test]
fn request_matches_contract() {
    let request = RestartOrbRequest {
        method: Method::POST,
        path: round_trip(json!({"project": PROJECT_ID, "orb": ORB_ID})),
        headers: round_trip(json!({"Idempotency-Key": KEY, "If-Match": ETAG})),
        body: round_trip(json!({"force": false, "timeout_s": 45})),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/orbs/{}/restart",
            request.path.project.0, request.path.orb.0
        ),
        format!(
            "/api/v1{}",
            PATH.replace("{project}", PROJECT_ID)
                .replace("{orb}", ORB_ID)
        ),
    );
    assert_eq!(request.headers.idempotency_key.as_deref(), Some(KEY));
    assert_eq!(request.headers.if_match.as_deref(), Some(ETAG));
    assert_eq!(request.body.force, Some(false));
    assert_eq!(request.body.timeout_s, Some(45));

    round_trip::<RestartOrbHeaders>(json!({}));
    round_trip::<StopRequest>(json!({}));
    round_trip::<StopRequest>(json!({"timeout_s": 0}));
    round_trip::<StopRequest>(json!({"timeout_s": MAX_TIMEOUT_S}));
    round_trip::<RestartOrbHeaders>(json!({"Idempotency-Key": "x".repeat(MAX_KEY_LENGTH)}));
}

#[test]
fn invalid_requests_are_rejected() {
    let path = json!({"project": PROJECT_ID, "orb": ORB_ID});
    reject_missing::<RestartOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        let mut invalid = path.clone();
        invalid[field] = json!("not-a-uuid");
        assert!(
            serde_json::from_value::<RestartOrbPath>(invalid).is_err(),
            "invalid {field}"
        );
    }

    for invalid in [
        json!({"Idempotency-Key": "x".repeat(MAX_KEY_LENGTH + 1)}),
        json!({"Idempotency-Key": null}),
        json!({"If-Match": null}),
        json!({"If-Match": 1}),
    ] {
        assert!(
            serde_json::from_value::<RestartOrbHeaders>(invalid.clone()).is_err(),
            "{invalid}"
        );
    }
    for invalid in [
        Value::Null,
        json!({"force": "false"}),
        json!({"force": null}),
        json!({"timeout_s": null}),
        json!({"timeout_s": -1}),
        json!({"timeout_s": MAX_TIMEOUT_S + 1}),
    ] {
        assert!(
            serde_json::from_value::<StopRequest>(invalid.clone()).is_err(),
            "{invalid}"
        );
    }
}

#[test]
fn accepted_response_matches_operation() {
    let wire = json!({
        "id": OPERATION_ID,
        "kind": "orb.restart",
        "state": "queued",
        "target": {"type": "orb", "id": ORB_ID},
        "steps": [
            {"seq": 1, "name": "Stop Orb", "state": "pending"},
            {"seq": 2, "name": "Start Orb", "state": "pending"}
        ],
        "created_by": {"name": "fixture-member", "kind": "account"},
        "created_at": "2026-01-02T03:04:05Z"
    });
    round_trip::<Operation>(wire.clone());

    let schemas = block(OPENAPI, "  schemas:");
    let operation = block(schemas, "    Operation:");
    let required = |schema| {
        block(schema, "      required:")
            .lines()
            .map(|line| line.strip_prefix("      - ").unwrap())
            .collect::<Vec<_>>()
    };
    let fields = required(operation);
    assert_eq!(fields.len(), wire.as_object().unwrap().len());
    reject_missing::<Operation>(&wire, &fields);
    reject_missing::<OperationTarget>(&wire["target"], &["type", "id"]);
    reject_missing::<OperationStep>(
        &wire["steps"][0],
        &required(block(schemas, "    OperationStep:")),
    );
    reject_missing::<Actor>(&wire["created_by"], &required(block(schemas, "    Actor:")));
}

#[test]
fn openapi_declares_restart_orb_contract() {
    assert!(OPENAPI.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(OPENAPI, &format!("  {PATH}:"));
    let post = block(path, "    post:");
    assert!(post.contains("      operationId: restartOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));

    // Path-item parameters apply to POST alongside parameters declared on POST.
    let post_parameters = block(post, "      parameters:");
    let components = block(OPENAPI, "  parameters:");
    for (component, name) in [("ProjectId", "project"), ("OrbId", "orb")] {
        let reference = format!("    - $ref: '#/components/parameters/{component}'\n");
        assert!(
            path.lines().any(|line| line == reference.trim_end())
                || post_parameters.contains(&format!("  {reference}"))
        );
        let parameter = block(components, &format!("    {component}:"));
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: path\n      required: true\n"
        )));
        assert!(
            block(parameter, "      schema:")
                .starts_with("        type: string\n        format: uuid\n")
        );
    }
    for (component, name) in [
        ("IdempotencyKey", "Idempotency-Key"),
        ("IfMatch", "If-Match"),
    ] {
        assert!(post_parameters.contains(&format!(
            "      - $ref: '#/components/parameters/{component}'\n"
        )));
        let parameter = block(components, &format!("    {component}:"));
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: header\n")));
        assert!(!parameter.contains("      required: true\n"));
        let schema = block(parameter, "      schema:");
        assert!(schema.starts_with("        type: string\n"));
        if component == "IdempotencyKey" {
            assert!(schema.contains(&format!("        maxLength: {MAX_KEY_LENGTH}\n")));
        }
    }

    let body = block(post, "      requestBody:");
    assert!(body.starts_with("        required: true\n"));
    assert!(
        block(body, "          application/json:")
            .contains("$ref: '#/components/schemas/StopRequest'")
    );
    let stop = block(block(OPENAPI, "  schemas:"), "    StopRequest:");
    assert!(stop.starts_with("      type: object\n"));
    assert!(!stop.contains("      required:"));
    let force = block(stop, "        force:");
    assert!(force.contains("          type: boolean\n"));
    assert!(force.contains("          default: false\n"));
    let timeout = block(stop, "        timeout_s:");
    assert!(timeout.contains("          type: integer\n"));
    assert!(timeout.contains("          default: 120\n"));
    assert!(timeout.contains("          minimum: 0\n"));
    assert!(timeout.contains(&format!("          maximum: {MAX_TIMEOUT_S}\n")));

    let accepted = block(
        post,
        &format!("        '{}':", StatusCode::ACCEPTED.as_u16()),
    );
    assert!(accepted.contains("$ref: '#/components/responses/Accepted'"));
    let response = block(block(OPENAPI, "  responses:"), "    Accepted:");
    assert!(
        block(response, "        application/json:")
            .contains("$ref: '#/components/schemas/Operation'")
    );
}
