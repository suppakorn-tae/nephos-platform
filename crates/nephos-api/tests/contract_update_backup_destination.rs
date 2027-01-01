//! Verify updateBackupDestination request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/backup-destinations/{destination}";
const JSON: &str = "application/json";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000001";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const IF_MATCH: &str = "\"destination-v1\"";
const ETAG: &str = "\"destination-v2\"";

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
struct UpdateBackupDestinationPath {
    destination: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateBackupDestinationHeaders {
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
struct BackupDestination {
    #[serde(deserialize_with = "nonempty")]
    name: String,
    kind: DestinationKind,
    #[serde(deserialize_with = "nonempty")]
    source: String,
    external: bool,
    mount_identity: String,
    id: Uuid,
    revision: NonZeroU64,
    etag: String,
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
    last_test_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    available_bytes: Option<Option<i64>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    status: Option<String>,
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
        "external": true,
        "mount_identity": "fixture-mount"
    })
}

#[test]
fn request_matches_contract() {
    let wire = destination_input();
    let path: UpdateBackupDestinationPath = round_trip(json!({"destination": DESTINATION}));
    let route = PATH.replace("{destination}", &path.destination.0);
    let headers: UpdateBackupDestinationHeaders =
        round_trip(json!({"Idempotency-Key": KEY, "If-Match": IF_MATCH}));
    let body: DestinationInput = round_trip(wire.clone());
    let request = Request::put(format!("/api/v1{route}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PUT);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/admin/backup-destinations/{DESTINATION}")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()[header::IF_MATCH], IF_MATCH);
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateBackupDestinationHeaders>(json!({}));
    round_trip::<UpdateBackupDestinationHeaders>(json!({"Idempotency-Key": "x".repeat(255)}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"destination": DESTINATION});
    reject_missing::<UpdateBackupDestinationPath>(&path, &["destination"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        let invalid = json!({"destination": value});
        assert!(
            serde_json::from_value::<UpdateBackupDestinationPath>(invalid.clone()).is_err(),
            "invalid path {invalid}"
        );
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!("x".repeat(256)), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<UpdateBackupDestinationHeaders>(
                json!({"Idempotency-Key": value})
            )
            .is_err(),
            "invalid Idempotency-Key {value}"
        );
    }

    for value in [json!(42), Value::Null] {
        let invalid = json!({"If-Match": value});
        assert!(
            serde_json::from_value::<UpdateBackupDestinationHeaders>(invalid.clone()).is_err(),
            "invalid headers {invalid}"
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
        ("id", json!(DESTINATION)),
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
    let mut wire = destination_input();
    wire["id"] = json!(DESTINATION);
    wire["revision"] = json!(2);
    wire["etag"] = json!(ETAG);
    wire["last_test_at"] = json!("2026-01-02T03:04:05Z");
    wire["available_bytes"] = Value::Null;
    let destination: BackupDestination = round_trip(wire.clone());
    let ok = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .header(header::ETAG, &destination.etag)
        .body(serde_json::to_vec(&destination).unwrap())
        .unwrap();

    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(ok.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(ok.headers()[header::ETAG], ETAG);
    assert_eq!(serde_json::from_slice::<Value>(ok.body()).unwrap(), wire);
    reject_missing::<BackupDestination>(&wire, &required_fields(schema("BackupDestination"), 6));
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
fn openapi_declares_update_backup_destination_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let put = block(path, 4, "put");
    assert!(put.starts_with("      operationId: updateBackupDestination\n"));
    assert!(put.contains("      x-min-role: admin\n"));
    assert!(put.contains("      x-write: true\n"));

    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let put_parameters = block(put, 6, "parameters");
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(put_parameters.lines())
        .map(str::trim_start)
        .collect();
    assert_eq!(
        parameters,
        [
            "- $ref: '#/components/parameters/DestinationId'",
            "- $ref: '#/components/parameters/IdempotencyKey'",
            "- $ref: '#/components/parameters/IfMatch'",
        ]
    );

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    let destination = block(parameters, 4, "DestinationId");
    assert!(
        destination.starts_with("      name: destination\n      in: path\n      required: true\n")
    );
    let destination_schema = block(destination, 6, "schema");
    assert!(destination_schema.contains("        type: string\n"));
    assert!(destination_schema.contains("        format: uuid\n"));

    let parameter = block(parameters, 4, "IdempotencyKey");
    assert!(parameter.starts_with("      name: Idempotency-Key\n      in: header\n"));
    assert!(!parameter.contains("      required: true\n"));
    let parameter_schema = block(parameter, 6, "schema");
    assert!(parameter_schema.contains("        type: string\n"));
    assert!(parameter_schema.contains("        maxLength: 255\n"));

    let if_match = block(parameters, 4, "IfMatch");
    assert!(if_match.starts_with("      name: If-Match\n      in: header\n"));
    assert!(!if_match.contains("      required: true\n"));
    assert!(block(if_match, 6, "schema").contains("        type: string\n"));

    let request = block(put, 6, "requestBody");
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

    let responses = block(put, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(
        block(block(ok, 10, "content"), 12, JSON)
            .contains("$ref: '#/components/schemas/BackupDestination'")
    );
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
    assert_eq!(
        required_fields(schema("BackupDestination"), 6),
        [
            "name",
            "kind",
            "source",
            "external",
            "id",
            "revision",
            "etag",
            "mount_identity"
        ]
    );
}
