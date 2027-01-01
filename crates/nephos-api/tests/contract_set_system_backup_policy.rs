//! Verify setSystemBackupPolicy request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/system-backup-policy";
const JSON: &str = "application/json";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000001";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const REQUEST_TAG: &str = "\"system-backup-policy-v1\"";
const RESPONSE_TAG: &str = "\"system-backup-policy-v2\"";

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

fn optional_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, Serialize)]
struct SetSystemBackupPolicyHeaders {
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
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct SystemBackupPolicy {
    destination_id: Uuid,
    revision: NonZeroU64,
    #[serde(deserialize_with = "non_empty_string")]
    public_recipient: String,
    #[serde(deserialize_with = "Option::deserialize")]
    cron_expr: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_keep_last",
        skip_serializing_if = "Option::is_none"
    )]
    keep_last: Option<NonZeroU64>,
}

fn non_empty_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("expected a non-empty string"));
    }
    Ok(value)
}

fn optional_keep_last<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<NonZeroU64>, D::Error> {
    NonZeroU64::deserialize(deserializer).map(Some)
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

fn policy_fixtures(revision: u64) -> [Value; 2] {
    [
        json!({
            "destination_id": DESTINATION,
            "revision": revision,
            "public_recipient": "fixture-public-recipient",
            "cron_expr": "0 3 * * 1",
            "keep_last": 7
        }),
        json!({
            "destination_id": DESTINATION,
            "revision": revision,
            "public_recipient": "fixture-public-recipient",
            "cron_expr": null
        }),
    ]
}

#[test]
fn request_matches_contract() {
    let [scheduled, manual] = policy_fixtures(1);
    for (wire, header_wire, expected_key, expected_tag) in [
        (
            scheduled,
            json!({"Idempotency-Key": KEY, "If-Match": REQUEST_TAG}),
            Some(KEY),
            Some(REQUEST_TAG),
        ),
        (manual, json!({}), None, None),
    ] {
        let headers: SetSystemBackupPolicyHeaders = round_trip(header_wire);
        let body: SystemBackupPolicy = round_trip(wire.clone());
        let mut request = Request::put(format!("/api/v1{PATH}")).header(header::CONTENT_TYPE, JSON);
        if let Some(key) = headers.idempotency_key {
            request = request.header("Idempotency-Key", key);
        }
        if let Some(tag) = headers.if_match {
            request = request.header(header::IF_MATCH, tag);
        }
        let request = request.body(serde_json::to_vec(&body).unwrap()).unwrap();

        assert_eq!(request.method(), Method::PUT);
        assert_eq!(request.uri().path(), "/api/v1/admin/system-backup-policy");
        assert!(request.uri().query().is_none());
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
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }

    round_trip::<SetSystemBackupPolicyHeaders>(json!({"Idempotency-Key": "x".repeat(255)}));
}

#[test]
fn invalid_requests_are_rejected() {
    for (name, value) in [
        ("Idempotency-Key", json!("x".repeat(256))),
        ("Idempotency-Key", json!(42)),
        ("Idempotency-Key", Value::Null),
        ("If-Match", json!(42)),
        ("If-Match", Value::Null),
    ] {
        assert!(
            serde_json::from_value::<SetSystemBackupPolicyHeaders>(json!({name: value})).is_err(),
            "invalid {name}"
        );
    }

    let [scheduled, manual] = policy_fixtures(1);
    let required = required_fields(schema("SystemBackupPolicy"), 6);
    reject_missing::<SystemBackupPolicy>(&scheduled, &required);
    reject_missing::<SystemBackupPolicy>(&manual, &required);
    assert!(serde_json::from_slice::<SystemBackupPolicy>(b"").is_err());
    assert!(serde_json::from_value::<SystemBackupPolicy>(Value::Null).is_err());

    for (field, value) in [
        ("destination_id", json!("bad-uuid")),
        ("revision", json!(0)),
        ("public_recipient", json!("")),
        ("cron_expr", json!(42)),
        ("keep_last", json!(0)),
        ("keep_last", Value::Null),
        ("extra", json!(true)),
    ] {
        let mut invalid = scheduled.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<SystemBackupPolicy>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let required = required_fields(schema("SystemBackupPolicy"), 6);
    for wire in policy_fixtures(2) {
        let fixture: SystemBackupPolicy = round_trip(wire.clone());
        let response = Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, JSON)
            .header(header::ETAG, RESPONSE_TAG)
            .body(serde_json::to_vec(&fixture).unwrap())
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(response.headers()[header::ETAG], RESPONSE_TAG);
        assert_eq!(
            serde_json::from_slice::<Value>(response.body()).unwrap(),
            wire
        );
        reject_missing::<SystemBackupPolicy>(&wire, &required);
    }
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
fn openapi_declares_set_system_backup_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let put = block(path, 4, "put");
    assert!(put.starts_with("      operationId: setSystemBackupPolicy\n"));
    assert!(put.contains("      x-min-role: admin\n"));
    assert!(put.contains("      x-write: true\n"));

    assert!(optional_block(path, 4, "parameters").is_none());
    let parameters: Vec<_> = block(put, 6, "parameters")
        .lines()
        .map(str::trim_start)
        .collect();
    assert_eq!(
        parameters,
        [
            "- $ref: '#/components/parameters/IdempotencyKey'",
            "- $ref: '#/components/parameters/IfMatch'"
        ]
    );
    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let idempotency_key = block(components, 4, "IdempotencyKey");
    assert!(idempotency_key.starts_with("      name: Idempotency-Key\n      in: header\n"));
    assert!(!idempotency_key.contains("      required: true\n"));
    let idempotency_schema = block(idempotency_key, 6, "schema");
    assert!(idempotency_schema.contains("        type: string\n"));
    assert!(idempotency_schema.contains("        maxLength: 255\n"));

    let if_match = block(components, 4, "IfMatch");
    assert!(if_match.starts_with("      name: If-Match\n      in: header\n"));
    assert!(!if_match.contains("      required: true\n"));
    assert_eq!(block(if_match, 6, "schema").trim(), "type: string");

    let request = block(put, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let content = block(request, 8, "content");
    let request_schema = block(block(content, 10, JSON), 12, "schema");
    assert_eq!(
        request_schema.trim(),
        "$ref: '#/components/schemas/SystemBackupPolicy'"
    );

    let policy = schema("SystemBackupPolicy");
    assert_eq!(
        required_fields(policy, 6),
        [
            "destination_id",
            "revision",
            "public_recipient",
            "cron_expr"
        ]
    );
    assert!(policy.contains("      additionalProperties: false\n"));

    let responses = block(put, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/SystemBackupPolicy'"
    );
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
}
