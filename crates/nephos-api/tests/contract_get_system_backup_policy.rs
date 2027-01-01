//! Verify getSystemBackupPolicy request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/system-backup-policy";
const JSON: &str = "application/json";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000001";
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

fn optional_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, Serialize)]
struct GetSystemBackupPolicyHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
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

#[test]
fn request_matches_contract() {
    for (wire, expected_tag) in [
        (json!({"If-None-Match": REQUEST_TAG}), Some(REQUEST_TAG)),
        (json!({}), None),
    ] {
        let headers: GetSystemBackupPolicyHeaders = round_trip(wire);
        let mut request = Request::get(format!("/api/v1{PATH}"));
        if let Some(tag) = headers.if_none_match {
            request = request.header(header::IF_NONE_MATCH, tag);
        }
        let request = request.body(Vec::<u8>::new()).unwrap();

        assert_eq!(request.method(), Method::GET);
        assert_eq!(request.uri().path(), "/api/v1/admin/system-backup-policy");
        assert!(request.uri().query().is_none());
        assert_eq!(
            request
                .headers()
                .get(header::IF_NONE_MATCH)
                .map(|tag| tag.to_str().unwrap()),
            expected_tag
        );
        assert!(!request.headers().contains_key(header::CONTENT_TYPE));
        assert!(request.body().is_empty());
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<GetSystemBackupPolicyHeaders>(json!({"If-None-Match": value}))
                .is_err(),
            "invalid If-None-Match {value}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let scheduled = json!({
        "destination_id": DESTINATION,
        "revision": 2,
        "public_recipient": "fixture-public-recipient",
        "cron_expr": "0 3 * * 1",
        "keep_last": 7
    });
    let manual = json!({
        "destination_id": DESTINATION,
        "revision": 2,
        "public_recipient": "fixture-public-recipient",
        "cron_expr": null
    });
    for policy in [&scheduled, &manual, &Value::Null] {
        let fixture = round_trip::<Option<SystemBackupPolicy>>(policy.clone());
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
            &serde_json::from_slice::<Value>(response.body()).unwrap(),
            policy
        );
    }
    let required = required_fields(schema("SystemBackupPolicy"), 6);
    reject_missing::<SystemBackupPolicy>(&scheduled, &required);
    reject_missing::<SystemBackupPolicy>(&manual, &required);

    let not_modified = Response::builder()
        .status(StatusCode::NOT_MODIFIED)
        .body(Vec::<u8>::new())
        .unwrap();
    assert_eq!(not_modified.status(), StatusCode::NOT_MODIFIED);
    assert!(not_modified.body().is_empty());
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
fn openapi_declares_get_system_backup_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: getSystemBackupPolicy\n"));
    assert!(get.contains("      x-min-role: admin\n"));
    assert!(get.contains("      x-write: false\n"));

    let components = block(CONTRACT, 0, "components");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let get_parameters = optional_block(get, 6, "parameters").unwrap_or_default();
    // Path-item parameters apply to GET along with its own parameters.
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(get_parameters.lines())
        .map(str::trim_start)
        .collect();
    assert_eq!(
        parameters,
        ["- $ref: '#/components/parameters/IfNoneMatch'"]
    );
    let parameter = block(block(components, 2, "parameters"), 4, "IfNoneMatch");
    assert!(parameter.starts_with("      name: If-None-Match\n      in: header\n"));
    assert!(!parameter.contains("      required: true\n"));
    assert!(block(parameter, 6, "schema").contains("        type: string\n"));
    assert!(optional_block(get, 6, "requestBody").is_none());

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    let variants: Vec<_> = block(response_schema, 16, "oneOf")
        .lines()
        .map(str::trim_start)
        .collect();
    assert_eq!(
        variants,
        [
            "- $ref: '#/components/schemas/SystemBackupPolicy'",
            "- type: 'null'"
        ]
    );
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));

    assert!(block(responses, 8, "'304'").contains("$ref: '#/components/responses/NotModified'"));
    let not_modified = block(block(components, 2, "responses"), 4, "NotModified");
    assert!(optional_block(not_modified, 6, "content").is_none());
}
