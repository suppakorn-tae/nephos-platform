//! Verify restoreBackup request and response fixtures against the API contract.

use std::collections::HashSet;
use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/backups/{backup}/restore";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const BACKUP: &str = "0195fa62-4820-7000-8000-000000000002";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const TARGET_ORB: &str = "0195fa62-4820-7000-8000-000000000005";
const NODE: &str = "0195fa62-4820-7000-8000-000000000006";
const SOURCE_VOLUME: &str = "0195fa62-4820-7000-8000-000000000007";
const TARGET_VOLUME: &str = "0195fa62-4820-7000-8000-000000000008";
const ETAG: &str = "\"orb-v1\"";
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

#[derive(Debug, Deserialize, Serialize)]
struct RestoreBackupPath {
    project: Uuid,
    backup: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct RestoreBackupHeaders {
    #[serde(rename = "Idempotency-Key", deserialize_with = "idempotency_key")]
    idempotency_key: String,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(key)
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
enum RestoreRequest {
    NewOrb {
        #[serde(
            default,
            deserialize_with = "present_name",
            skip_serializing_if = "Option::is_none"
        )]
        new_orb_name: Option<String>,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        node_id: Option<Uuid>,
    },
    Replace {
        target_orb_id: Uuid,
        #[serde(deserialize_with = "strong_etag")]
        target_orb_etag: String,
        #[serde(deserialize_with = "disk_mappings")]
        disk_mappings: Vec<RestoreDiskMapping>,
    },
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct RestoreDiskMapping {
    source_volume_id: Uuid,
    target_volume_id: Uuid,
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn present_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let name = String::deserialize(deserializer)?;
    if name.len() <= 63
        && name.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    {
        Ok(Some(name))
    } else {
        Err(D::Error::custom("expected a lowercase Orb name"))
    }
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

fn disk_mappings<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<RestoreDiskMapping>, D::Error> {
    let mappings = Vec::<RestoreDiskMapping>::deserialize(deserializer)?;
    let mut pairs = HashSet::new();
    if mappings.is_empty()
        || !mappings
            .iter()
            .all(|mapping| pairs.insert((&mapping.source_volume_id.0, &mapping.target_volume_id.0)))
    {
        return Err(D::Error::custom(
            "expected a nonempty list of unique disk mappings",
        ));
    }
    Ok(mappings)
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

fn replacement_body() -> Value {
    json!({
        "mode": "replace",
        "target_orb_id": TARGET_ORB,
        "target_orb_etag": ETAG,
        "disk_mappings": [{"source_volume_id": SOURCE_VOLUME, "target_volume_id": TARGET_VOLUME}]
    })
}

#[test]
fn request_matches_contract() {
    let path: RestoreBackupPath = round_trip(json!({"project": PROJECT, "backup": BACKUP}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{backup}", &path.backup.0);
    for wire in [
        json!({"mode": "new_orb"}),
        json!({"mode": "new_orb", "new_orb_name": "fixture-restore", "node_id": NODE}),
        replacement_body(),
    ] {
        let headers: RestoreBackupHeaders = round_trip(json!({"Idempotency-Key": KEY}));
        let body: RestoreRequest = round_trip(wire.clone());
        let request = Request::post(format!("/api/v1{route}"))
            .header("Idempotency-Key", headers.idempotency_key)
            .header(header::CONTENT_TYPE, JSON)
            .body(serde_json::to_vec(&body).unwrap())
            .unwrap();

        assert_eq!(request.method(), Method::POST);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/backups/{BACKUP}/restore")
        );
        assert!(request.uri().query().is_none());
        assert_eq!(request.headers()["Idempotency-Key"], KEY);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }

    round_trip::<RestoreBackupHeaders>(json!({"Idempotency-Key": "x".repeat(255)}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "backup": BACKUP});
    reject_missing::<RestoreBackupPath>(&path, &["project", "backup"]);
    for field in ["project", "backup"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<RestoreBackupPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<RestoreBackupHeaders>(&json!({"Idempotency-Key": KEY}), &["Idempotency-Key"]);
    for value in [json!("x".repeat(256)), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<RestoreBackupHeaders>(json!({"Idempotency-Key": value}))
                .is_err(),
            "invalid Idempotency-Key {value}"
        );
    }

    let replace = replacement_body();
    let restore = schema("RestoreRequest");
    reject_missing::<RestoreRequest>(&replace, &required_fields(restore, 6));
    reject_missing::<RestoreRequest>(&replace, &required_fields(block(restore, 6, "oneOf"), 8));
    let mapping = &replace["disk_mappings"][0];
    reject_missing::<RestoreDiskMapping>(
        mapping,
        &required_fields(schema("RestoreDiskMapping"), 6),
    );

    for (field, value) in [
        ("target_orb_id", json!("bad-uuid")),
        ("target_orb_etag", json!("unquoted")),
        ("target_orb_etag", json!(concat!("W/", "\"orb-v1\""))),
        ("target_orb_etag", Value::Null),
        ("disk_mappings", json!([])),
        ("disk_mappings", json!([mapping, mapping])),
        (
            "disk_mappings",
            json!([{"source_volume_id": SOURCE_VOLUME}]),
        ),
        (
            "disk_mappings",
            json!([{"source_volume_id": SOURCE_VOLUME, "target_volume_id": "bad-uuid"}]),
        ),
        ("new_orb_name", json!("fixture-restore")),
        ("node_id", json!(NODE)),
    ] {
        let mut invalid = replace.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<RestoreRequest>(invalid).is_err(),
            "invalid replace field {field}"
        );
    }
    for invalid in [
        Value::Null,
        json!({"mode": "unsupported"}),
        json!({"mode": "new_orb", "new_orb_name": "Bad name"}),
        json!({"mode": "new_orb", "new_orb_name": null}),
        json!({"mode": "new_orb", "node_id": "bad-uuid"}),
        json!({"mode": "new_orb", "target_orb_id": TARGET_ORB}),
        json!({"mode": "new_orb", "target_orb_etag": ETAG}),
        json!({"mode": "new_orb", "disk_mappings": [mapping]}),
    ] {
        assert!(
            serde_json::from_value::<RestoreRequest>(invalid.clone()).is_err(),
            "invalid body {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let operation = json!({
        "id": JOB,
        "kind": "backup.restore",
        "state": "queued",
        "target": {"type": "backup", "id": BACKUP},
        "steps": [{"seq": 1, "name": "Restore synthetic backup", "state": "pending"}],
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
fn openapi_declares_restore_backup_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: restoreBackup\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(post.contains("      x-lro: true\n"));

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let post_parameters = optional_block(post, 6, "parameters").unwrap_or_default();
    for (component, name, location, constraint) in [
        ("ProjectId", "project", "path", "format: uuid"),
        ("BackupId", "backup", "path", "format: uuid"),
        (
            "IdempotencyKey",
            "Idempotency-Key",
            "header",
            "maxLength: 255",
        ),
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
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        // The task fixture requires the key, while the shared OpenAPI parameter is optional.
        assert_eq!(
            parameter.contains("      required: true\n"),
            location == "path"
        );
        let parameter_schema = block(parameter, 6, "schema");
        assert!(parameter_schema.contains("        type: string\n"));
        assert!(parameter_schema.contains(&format!("        {constraint}\n")));
    }

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(
        block(block(request, 8, "content"), 10, JSON)
            .contains("$ref: '#/components/schemas/RestoreRequest'")
    );
    let restore = schema("RestoreRequest");
    assert_eq!(required_fields(restore, 6), ["mode"]);
    let modes = block(restore, 6, "oneOf");
    assert!(modes.contains("            const: new_orb\n"));
    assert!(modes.contains("            const: replace\n"));
    assert_eq!(
        required_fields(modes, 8),
        ["target_orb_id", "target_orb_etag", "disk_mappings"]
    );
    let properties = block(restore, 6, "properties");
    let mappings = block(properties, 8, "disk_mappings");
    assert!(mappings.contains("$ref: '#/components/schemas/RestoreDiskMapping'"));
    assert!(mappings.contains("          minItems: 1\n"));
    assert!(mappings.contains("          uniqueItems: true\n"));

    let responses = block(post, 6, "responses");
    let accepted = block(
        responses,
        8,
        &format!("'{}'", StatusCode::ACCEPTED.as_u16()),
    );
    assert!(accepted.contains("$ref: '#/components/responses/Accepted'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let accepted = block(block(components, 2, "responses"), 4, "Accepted");
    let content = block(accepted, 6, "content");
    assert!(block(content, 8, JSON).contains("$ref: '#/components/schemas/Operation'"));
    let headers = block(accepted, 6, "headers");
    assert!(block(headers, 8, "Location").contains("$ref: '#/components/headers/Location'"));

    let stale = block(
        responses,
        8,
        &format!("'{}'", StatusCode::PRECONDITION_FAILED.as_u16()),
    );
    assert!(
        stale.contains("PRECONDITION_FAILED: target_orb_etag did not match the replacement Orb.")
    );
    let content = block(stale, 10, "content");
    assert!(
        block(content, 12, "application/problem+json")
            .contains("$ref: '#/components/schemas/Problem'")
    );
    let headers = block(stale, 10, "headers");
    assert!(block(headers, 12, "X-Request-Id").contains("$ref: '#/components/headers/RequestId'"));
}
