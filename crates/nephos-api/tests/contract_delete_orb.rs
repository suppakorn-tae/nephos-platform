//! Verify deleteOrb request and response fixtures against the API contract.

use std::collections::HashSet;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}";
const JSON: &str = "application/json";
const PROJECT: &str = "0194861d-e520-7500-8000-000000000001";
const ORB: &str = "0194861d-e520-7500-8000-000000000002";
const VOLUME: &str = "0194861d-e520-7500-8000-000000000003";
const JOB: &str = "0194861d-e520-7500-8000-000000000004";
const REVIEWED_ETAG: &str = "\"orb-attachments-v1\"";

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
struct DeleteOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct DeleteOrbHeaders {
    #[serde(rename = "If-Match", deserialize_with = "strong_etag")]
    if_match: String,
}

fn strong_etag<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let opaque_tag = value
        .strip_prefix('"')
        .and_then(|tag| tag.strip_suffix('"'));
    if opaque_tag.is_some_and(|tag| {
        !tag.is_empty() && tag.bytes().all(|byte| matches!(byte, b'!' | b'#'..=b'~'))
    }) {
        Ok(value)
    } else {
        Err(D::Error::custom("expected one strong ETag"))
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct DeleteOrbRequest {
    #[serde(deserialize_with = "unique_volume_ids")]
    keep_volume_ids: Vec<Uuid>,
}

fn unique_volume_ids<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<Uuid>, D::Error> {
    let ids = Vec::<Uuid>::deserialize(deserializer)?;
    let mut seen = HashSet::new();
    if ids.iter().all(|id| seen.insert(id.0.as_str())) {
        Ok(ids)
    } else {
        Err(D::Error::custom("expected unique keep_volume_ids"))
    }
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
    let path: DeleteOrbPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let headers: DeleteOrbHeaders = round_trip(json!({"If-Match": REVIEWED_ETAG}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);

    for wire in [
        json!({"keep_volume_ids": [VOLUME]}),
        json!({"keep_volume_ids": []}),
    ] {
        let body: DeleteOrbRequest = round_trip(wire.clone());
        let request = Request::delete(format!("/api/v1{route}"))
            .header(header::IF_MATCH, &headers.if_match)
            .header(header::CONTENT_TYPE, JSON)
            .body(serde_json::to_vec(&body).unwrap())
            .unwrap();
        assert_eq!(request.method(), Method::DELETE);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/orbs/{ORB}")
        );
        assert_eq!(request.headers()[header::IF_MATCH], REVIEWED_ETAG);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<DeleteOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        let mut invalid = path.clone();
        invalid[field] = json!("not-a-uuid");
        assert!(
            serde_json::from_value::<DeleteOrbPath>(invalid).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn invalid_request_inputs_are_rejected() {
    reject_missing::<DeleteOrbHeaders>(&json!({"If-Match": REVIEWED_ETAG}), &["If-Match"]);
    for tag in [
        json!(null),
        json!("*"),
        json!(r#"W/"orb-attachments-v1""#),
        json!(r#""v1", "v2""#),
    ] {
        assert!(
            serde_json::from_value::<DeleteOrbHeaders>(json!({"If-Match": tag})).is_err(),
            "invalid If-Match {tag}"
        );
    }

    assert!(serde_json::from_slice::<DeleteOrbRequest>(b"").is_err());
    for body in [
        json!({}),
        json!({"keep_volume_ids": null}),
        json!({"keep_volume_ids": ["not-a-uuid"]}),
        json!({"keep_volume_ids": [VOLUME, VOLUME]}),
        json!({"keep_volume_ids": [], "extra": true}),
    ] {
        assert!(
            serde_json::from_value::<DeleteOrbRequest>(body.clone()).is_err(),
            "invalid request body {body}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "id": JOB,
        "kind": "orb.delete",
        "state": "queued",
        "project_id": PROJECT,
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Delete Orb", "state": "pending"}],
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
    let prefix = " ".repeat(indent + 2);
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&prefix))
        .map(str::len)
        .sum();
    &content[..len]
}

fn required_fields<'a>(schema: &'a str, indent: &str) -> Vec<&'a str> {
    let marker = format!("{indent}required:");
    let item = format!("{indent}- ");
    schema
        .lines()
        .skip_while(|line| *line != marker)
        .skip(1)
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_delete_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let delete = block(path, 4, "delete");
    assert!(delete.starts_with("      operationId: deleteOrb\n"));
    for extension in ["x-min-role: member", "x-write: true", "x-lro: true"] {
        assert!(
            delete
                .lines()
                .any(|line| line.strip_prefix("      ") == Some(extension))
        );
    }

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    for (component, name, location) in [
        ("ProjectId", "project", "path"),
        ("OrbId", "orb", "path"),
        ("RequiredIfMatch", "If-Match", "header"),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || delete
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: {location}\n      required: true\n"
        )));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        } else {
            assert!(schema.contains(concat!(r#"        pattern: ^"[\x21\x23-\x7e]+"$"#, "\n")));
        }
    }

    let request = block(delete, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(block(request, 10, JSON).contains("$ref: '#/components/schemas/DeleteOrbRequest'"));
    let schema = block(block(components, 2, "schemas"), 4, "DeleteOrbRequest");
    assert!(schema.starts_with("      type: object\n"));
    assert_eq!(required_fields(schema, "      "), ["keep_volume_ids"]);
    assert!(schema.contains("      additionalProperties: false\n"));
    let keep_ids = block(schema, 8, "keep_volume_ids");
    assert!(keep_ids.starts_with("          type: array\n"));
    assert!(keep_ids.contains("          uniqueItems: true\n"));
    assert!(
        block(keep_ids, 10, "items")
            .starts_with("            type: string\n            format: uuid\n")
    );

    let responses = block(delete, 6, "responses");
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
