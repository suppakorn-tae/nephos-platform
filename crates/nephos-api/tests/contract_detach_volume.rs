//! Verify detachVolume request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes/{volume}/detach";
const JSON: &str = "application/json";
const PROJECT: &str = "0194861d-e520-7500-8000-000000000001";
const VOLUME: &str = "0194861d-e520-7500-8000-000000000003";
const JOB: &str = "0194861d-e520-7500-8000-000000000004";
const KEY: &str = "0194861d-e520-7500-8000-000000000005";
const KEY_MAX_LENGTH: usize = 255;
const ETAG: &str = "\"volume-v1\"";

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
struct DetachVolumePath {
    project: Uuid,
    volume: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct DetachVolumeHeaders {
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
        deserialize_with = "present_if_match",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > KEY_MAX_LENGTH {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

fn present_if_match<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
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
    seq: NonZeroU64,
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
    let path: DetachVolumePath = round_trip(json!({"project": PROJECT, "volume": VOLUME}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{volume}", &path.volume.0);

    for (wire, expected_key, expected_tag) in [
        (
            json!({"Idempotency-Key": KEY, "If-Match": ETAG}),
            Some(KEY),
            Some(ETAG),
        ),
        (json!({}), None, None),
    ] {
        let headers: DetachVolumeHeaders = round_trip(wire);
        let mut request = Request::post(format!("/api/v1{route}"));
        if let Some(key) = headers.idempotency_key {
            request = request.header("Idempotency-Key", key);
        }
        if let Some(tag) = headers.if_match {
            request = request.header(header::IF_MATCH, tag);
        }
        let request = request.body(Vec::<u8>::new()).unwrap();

        assert_eq!(request.method(), Method::POST);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/volumes/{VOLUME}/detach")
        );
        assert_eq!(
            request
                .headers()
                .get("Idempotency-Key")
                .map(|key| key.to_str().unwrap()),
            expected_key
        );
        assert_eq!(
            request
                .headers()
                .get(header::IF_MATCH)
                .map(|tag| tag.to_str().unwrap()),
            expected_tag
        );
        assert!(!request.headers().contains_key(header::CONTENT_TYPE));
        assert!(request.body().is_empty());
    }
    round_trip::<DetachVolumeHeaders>(json!({"Idempotency-Key": "x".repeat(KEY_MAX_LENGTH)}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "volume": VOLUME});
    reject_missing::<DetachVolumePath>(&path, &["project", "volume"]);
    for field in ["project", "volume"] {
        for value in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<DetachVolumePath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_request_headers_are_rejected() {
    for invalid in [
        json!({"Idempotency-Key": "x".repeat(KEY_MAX_LENGTH + 1)}),
        json!({"Idempotency-Key": null}),
        json!({"Idempotency-Key": 42}),
        json!({"If-Match": null}),
        json!({"If-Match": 42}),
    ] {
        assert!(
            serde_json::from_value::<DetachVolumeHeaders>(invalid.clone()).is_err(),
            "invalid headers: {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "id": JOB,
        "kind": "volume.detach",
        "state": "queued",
        "project_id": PROJECT,
        "target": {"type": "volume", "id": VOLUME},
        "steps": [{"seq": 1, "name": "Detach Volume", "state": "pending"}],
        "created_by": {"name": "synthetic-member", "kind": "account"},
        "created_at": "2026-01-02T03:04:05Z"
    });
    let operation: Operation = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::ACCEPTED)
        .header(
            header::LOCATION,
            format!("/api/v1/operations/{}", operation.id.0),
        )
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&operation).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::ACCEPTED);
    assert_eq!(
        response.headers()[header::LOCATION],
        format!("/api/v1/operations/{JOB}")
    );
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );

    let schemas = block(block(CONTRACT, 0, "components"), 2, "schemas");
    let operation = block(schemas, 4, "Operation");
    let target = block(block(operation, 6, "properties"), 8, "target");
    reject_missing::<Operation>(&wire, &required_fields(operation, "      "));
    reject_missing::<OperationTarget>(&wire["target"], &required_fields(target, "          "));
    reject_missing::<OperationStep>(
        &wire["steps"][0],
        &required_fields(block(schemas, 4, "OperationStep"), "      "),
    );
    reject_missing::<Actor>(
        &wire["created_by"],
        &required_fields(block(schemas, 4, "Actor"), "      "),
    );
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
    let prefix = " ".repeat(indent + 1);
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&prefix))
        .map(str::len)
        .sum();
    &content[..len]
}

fn required_fields<'a>(schema: &'a str, indent: &str) -> Vec<&'a str> {
    list_items(schema, indent, "required").collect()
}

fn list_items<'a>(source: &'a str, indent: &str, key: &str) -> impl Iterator<Item = &'a str> {
    let marker = format!("{indent}{key}:");
    let item = format!("{indent}- ");
    source
        .lines()
        .skip_while(move |line| *line != marker)
        .skip(1)
        .map_while(move |line| line.strip_prefix(&item))
}

#[test]
fn openapi_declares_detach_volume_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: detachVolume\n"));
    for extension in ["x-min-role: member", "x-write: true", "x-lro: true"] {
        assert!(
            post.lines()
                .any(|line| line.strip_prefix("      ") == Some(extension))
        );
    }

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    let effective_parameters: Vec<_> = list_items(path, "    ", "parameters")
        .chain(list_items(post, "      ", "parameters"))
        .collect();
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("VolumeId", "volume", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
    ] {
        let reference = format!("$ref: '#/components/parameters/{component}'");
        assert!(
            effective_parameters.contains(&reference.as_str()),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        } else if component == "IdempotencyKey" {
            assert!(schema.contains(&format!("        maxLength: {KEY_MAX_LENGTH}\n")));
        } else {
            assert_eq!(schema, "        type: string\n");
        }
    }
    assert!(!post.lines().any(|line| line == "      requestBody:"));

    let responses = block(post, 6, "responses");
    let accepted = block(
        responses,
        8,
        &format!("'{}'", StatusCode::ACCEPTED.as_u16()),
    );
    assert_eq!(
        accepted,
        "          $ref: '#/components/responses/Accepted'\n"
    );
    let accepted = block(block(components, 2, "responses"), 4, "Accepted");
    assert!(block(accepted, 8, JSON).contains("$ref: '#/components/schemas/Operation'"));
    assert!(block(accepted, 8, "Location").contains("$ref: '#/components/headers/Location'"));
}
