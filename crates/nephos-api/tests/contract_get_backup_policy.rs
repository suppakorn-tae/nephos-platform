//! Verify getBackupPolicy request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/backup-policy";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const REQUEST_TAG: &str = "\"backup-policy-v1\"";
const RESPONSE_TAG: &str = "\"backup-policy-v2\"";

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
struct GetBackupPolicyPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct GetBackupPolicyHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(untagged)]
enum BackupPolicyState {
    Disabled(BackupPolicyDisabled),
    Enabled(BackupPolicy),
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct BackupPolicyDisabled {
    workload: Ref,
    #[serde(deserialize_with = "policy_enabled::<false, _>")]
    enabled: bool,
    etag: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct BackupPolicy {
    workload: Ref,
    #[serde(deserialize_with = "policy_enabled::<true, _>")]
    enabled: bool,
    etag: String,
    #[serde(flatten)]
    schedule: Schedule,
    keep_last: u64,
    enabled_at: String,
    next_run_at: String,
}

fn policy_enabled<'de, const EXPECTED: bool, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<bool, D::Error> {
    let enabled = bool::deserialize(deserializer)?;
    if enabled == EXPECTED {
        Ok(enabled)
    } else {
        Err(D::Error::custom("unexpected policy enabled value"))
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
enum Schedule {
    Interval { every_n: u64, unit: IntervalUnit },
    Cron { cron_expr: String },
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum IntervalUnit {
    Day,
    Week,
    Month,
}

#[derive(Debug, Deserialize, Serialize)]
struct Ref {
    id: Uuid,
    name: String,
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
    let path: GetBackupPolicyPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    for (wire, expected_tag) in [
        (json!({"If-None-Match": REQUEST_TAG}), Some(REQUEST_TAG)),
        (json!({}), None),
    ] {
        let headers: GetBackupPolicyHeaders = round_trip(wire);
        let mut request = Request::get(format!("/api/v1{route}"));
        if let Some(tag) = headers.if_none_match {
            request = request.header(header::IF_NONE_MATCH, tag);
        }
        let request = request.body(Vec::<u8>::new()).unwrap();

        assert_eq!(request.method(), Method::GET);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/backup-policy")
        );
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
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<GetBackupPolicyPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<GetBackupPolicyPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<GetBackupPolicyHeaders>(json!({"If-None-Match": value}))
                .is_err(),
            "invalid If-None-Match {value}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let workload = json!({"id": ORB, "name": "fixture-orb"});
    let disabled = json!({
        "workload": workload,
        "enabled": false,
        "etag": RESPONSE_TAG
    });
    let interval = json!({
        "workload": workload,
        "enabled": true,
        "etag": RESPONSE_TAG,
        "mode": "interval",
        "every_n": 2,
        "unit": "day",
        "keep_last": 7,
        "enabled_at": "2026-01-02T03:04:05Z",
        "next_run_at": "2026-01-04T03:04:05Z"
    });
    let cron = json!({
        "workload": workload,
        "enabled": true,
        "etag": RESPONSE_TAG,
        "mode": "cron",
        "cron_expr": "0 3 * * 1",
        "keep_last": 7,
        "enabled_at": "2026-01-02T03:04:05Z",
        "next_run_at": "2026-01-05T03:00:00Z"
    });
    let state = block(schema("BackupPolicyState"), 6, "oneOf");
    assert_eq!(
        state.lines().collect::<Vec<_>>(),
        [
            "      - $ref: '#/components/schemas/BackupPolicyDisabled'",
            "      - $ref: '#/components/schemas/BackupPolicy'"
        ]
    );
    let enabled_schema = schema("BackupPolicy");
    let modes = block(enabled_schema, 6, "oneOf");
    let (interval_schema, cron_schema) = modes
        .split_once("      - properties:\n          mode:\n            const: cron\n")
        .unwrap();
    assert!(interval_schema.contains("            const: interval\n"));

    for policy in [&disabled, &interval, &cron] {
        let response = Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, JSON)
            .header(header::ETAG, RESPONSE_TAG)
            .body(serde_json::to_vec(&round_trip::<BackupPolicyState>(policy.clone())).unwrap())
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(response.headers()[header::ETAG], RESPONSE_TAG);
        assert_eq!(
            &serde_json::from_slice::<Value>(response.body()).unwrap(),
            policy
        );
    }
    reject_missing::<BackupPolicyState>(
        &disabled,
        &required_fields(schema("BackupPolicyDisabled"), 6),
    );
    for (policy, mode_schema) in [(&interval, interval_schema), (&cron, cron_schema)] {
        reject_missing::<BackupPolicyState>(policy, &required_fields(enabled_schema, 6));
        reject_missing::<BackupPolicyState>(policy, &required_fields(mode_schema, 8));
    }
    reject_missing::<Ref>(&workload, &required_fields(schema("Ref"), 6));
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
fn openapi_declares_get_backup_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: getBackupPolicy\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let get_parameters = optional_block(get, 6, "parameters").unwrap_or_default();
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(get_parameters.lines())
        .collect();
    assert_eq!(parameters.len(), 3);
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IfNoneMatch", "If-None-Match", "header", false),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to GET along with its own parameters.
        assert!(
            parameters.iter().any(|line| line.trim_start() == reference),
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
    }
    assert!(optional_block(get, 6, "requestBody").is_none());

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    assert!(block(content, 12, JSON).contains("$ref: '#/components/schemas/BackupPolicyState'"));
    assert!(block(responses, 8, "'304'").contains("$ref: '#/components/responses/NotModified'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
}
