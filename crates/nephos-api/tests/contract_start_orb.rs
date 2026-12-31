//! Verify startOrb request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header::LOCATION};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/start";
const PROJECT: &str = "0194861d-e520-7500-8000-000000000001";
const ORB: &str = "0194861d-e520-7500-8000-000000000002";
const JOB: &str = "0194861d-e520-7500-8000-000000000003";
const KEY: &str = "0194861d-e520-7500-8000-000000000004";
const ETAG: &str = "\"orb-v1\"";
const KEY_MAX_LENGTH: usize = 255;
const OPERATION_REQUIRED: &[&str] = &[
    "id",
    "kind",
    "state",
    "target",
    "steps",
    "created_by",
    "created_at",
];

#[derive(Debug, Deserialize, Serialize)]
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
struct StartOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct StartOrbHeaders {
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
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > KEY_MAX_LENGTH {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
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
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<Uuid>,
    target: OperationTarget,
    steps: Vec<OperationStep>,
    created_by: Actor,
    created_at: String,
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
    let path: StartOrbPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let headers: StartOrbHeaders = round_trip(json!({"Idempotency-Key": KEY, "If-Match": ETAG}));

    let request = Request::builder()
        .method(Method::POST)
        .uri(format!(
            "/api/v1/projects/{}/orbs/{}/start",
            path.project.0, path.orb.0
        ))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header("If-Match", headers.if_match.unwrap())
        .body(())
        .unwrap();
    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/start")
    );
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()["If-Match"], ETAG);

    round_trip::<StartOrbHeaders>(json!({}));
    round_trip::<StartOrbHeaders>(json!({"Idempotency-Key": "x".repeat(KEY_MAX_LENGTH)}));
}

#[test]
fn invalid_request_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<StartOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        let mut invalid = path.clone();
        invalid[field] = json!("not-a-uuid");
        assert!(
            serde_json::from_value::<StartOrbPath>(invalid).is_err(),
            "invalid {field}"
        );
    }

    for headers in [
        json!({"Idempotency-Key": "x".repeat(KEY_MAX_LENGTH + 1), "If-Match": ETAG}),
        json!({"Idempotency-Key": null, "If-Match": ETAG}),
        json!({"Idempotency-Key": KEY, "If-Match": 42}),
        json!({"Idempotency-Key": KEY, "If-Match": null}),
    ] {
        assert!(
            serde_json::from_value::<StartOrbHeaders>(headers.clone()).is_err(),
            "{headers}"
        );
    }
}

#[test]
fn accepted_response_matches_operation() {
    let wire = json!({
        "id": JOB,
        "kind": "orb.start",
        "state": "queued",
        "project_id": PROJECT,
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Start Orb", "state": "pending"}],
        "created_by": {"name": "synthetic-member", "kind": "account"},
        "created_at": "2026-01-02T03:04:05Z"
    });
    let operation: Operation = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::ACCEPTED)
        .header(LOCATION, format!("/api/v1/operations/{}", operation.id.0))
        .body(operation)
        .unwrap();

    assert_eq!(response.status().as_u16(), 202);
    assert_eq!(
        response.headers()[LOCATION],
        format!("/api/v1/operations/{JOB}")
    );
    reject_missing::<Operation>(&wire, OPERATION_REQUIRED);
    reject_missing::<OperationTarget>(&wire["target"], &["type", "id"]);
    reject_missing::<OperationStep>(&wire["steps"][0], &["seq", "name", "state"]);
    reject_missing::<Actor>(&wire["created_by"], &["name", "kind"]);

    let mut invalid = wire;
    invalid["state"] = json!("pending");
    assert!(serde_json::from_value::<Operation>(invalid).is_err());
}

// Read a generated mapping entry up to its next sibling.
fn entry<'a>(mapping: &'a str, key: &str) -> &'a str {
    let indent = key.len() - key.trim_start().len();
    let heading = format!("{key}:\n");
    let contents = mapping
        .strip_prefix(&heading)
        .or_else(|| {
            mapping
                .split_once(&format!("\n{heading}"))
                .map(|(_, contents)| contents)
        })
        .unwrap();
    let length = contents
        .split_inclusive('\n')
        .take_while(|line| {
            let content = line.trim_start();
            let line_indent = line.len() - content.len();
            line_indent > indent || (line_indent == indent && content.starts_with("- "))
        })
        .map(str::len)
        .sum();
    &contents[..length]
}

#[test]
fn openapi_declares_start_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = entry(CONTRACT, &format!("  {PATH}"));
    let post = entry(path, "    post");
    assert!(post.starts_with("      operationId: startOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(!post.contains("      requestBody:"));

    let parameters = entry(post, "      parameters");
    let responses = entry(post, "      responses");
    let parameter_refs: Vec<_> = path
        .lines()
        .filter(|line| line.starts_with("    - "))
        .chain(parameters.lines())
        .map(str::trim)
        .collect();
    let components = CONTRACT.split_once("\ncomponents:\n").unwrap().1;
    for (component, name) in [("ProjectId", "project"), ("OrbId", "orb")] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(parameter_refs.contains(&reference.as_str()));
        let schema = entry(components, &format!("    {component}"));
        assert!(schema.starts_with(&format!(
            "      name: {name}\n      in: path\n      required: true\n"
        )));
        assert!(schema.contains("      schema:\n        type: string\n        format: uuid\n"));
    }
    for (component, name) in [
        ("IdempotencyKey", "Idempotency-Key"),
        ("IfMatch", "If-Match"),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(parameter_refs.contains(&reference.as_str()));
        let schema = entry(components, &format!("    {component}"));
        assert!(schema.starts_with(&format!("      name: {name}\n      in: header\n")));
        assert!(!schema.contains("      required: true"));
        assert!(schema.contains("      schema:\n        type: string\n"));
        if component == "IdempotencyKey" {
            assert!(schema.contains(&format!("        maxLength: {KEY_MAX_LENGTH}\n")));
        }
    }

    assert!(
        responses
            .starts_with("        '202':\n          $ref: '#/components/responses/Accepted'\n")
    );
    let accepted = entry(components, "    Accepted");
    assert!(accepted.contains("            $ref: '#/components/schemas/Operation'\n"));
    assert!(
        accepted.contains("        Location:\n          $ref: '#/components/headers/Location'\n")
    );
    let operation = entry(components, "    Operation");
    let required = entry(operation, "      required");
    let fields: Vec<_> = required
        .lines()
        .map(|line| line.strip_prefix("      - ").unwrap())
        .collect();
    assert_eq!(fields, OPERATION_REQUIRED);
}
