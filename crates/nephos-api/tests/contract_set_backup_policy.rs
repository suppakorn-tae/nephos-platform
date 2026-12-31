//! Verify setBackupPolicy request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/backup-policy";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000003";
const IDEMPOTENCY_KEY: &str = "0195fa62-4820-7000-8000-000000000004";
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

#[derive(Debug, Deserialize, Serialize)]
struct SetBackupPolicyPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct SetBackupPolicyHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
    #[serde(rename = "If-Match", deserialize_with = "strong_etag")]
    if_match: String,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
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
struct BackupPolicySet {
    destination_id: Uuid,
    #[serde(flatten)]
    schedule: Schedule,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    keep_last: Option<PositiveCount>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    start_now: Option<bool>,
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, Serialize)]
struct PositiveCount(std::num::NonZeroU64);

fn nonempty_cron<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("cron_expr must be nonempty"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, Serialize)]
struct BackupPolicy {
    workload: Ref,
    #[serde(deserialize_with = "policy_enabled")]
    enabled: bool,
    etag: String,
    #[serde(flatten)]
    schedule: Schedule,
    keep_last: PositiveCount,
    enabled_at: String,
    next_run_at: String,
}

fn policy_enabled<'de, D: Deserializer<'de>>(deserializer: D) -> Result<bool, D::Error> {
    let enabled = bool::deserialize(deserializer)?;
    if enabled {
        Ok(enabled)
    } else {
        Err(D::Error::custom("unexpected policy enabled value"))
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
enum Schedule {
    Interval {
        every_n: PositiveCount,
        unit: IntervalUnit,
    },
    Cron {
        #[serde(deserialize_with = "nonempty_cron")]
        cron_expr: String,
    },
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

fn interval_request() -> Value {
    json!({
        "destination_id": DESTINATION,
        "mode": "interval",
        "every_n": 2,
        "unit": "day",
        "keep_last": 7,
        "start_now": true
    })
}

fn cron_request() -> Value {
    json!({
        "destination_id": DESTINATION,
        "mode": "cron",
        "cron_expr": "0 3 * * 1"
    })
}

#[test]
fn request_matches_contract() {
    let path: SetBackupPolicyPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    for (wire, headers, expected_key) in [
        (
            interval_request(),
            json!({"If-Match": REQUEST_TAG, "Idempotency-Key": IDEMPOTENCY_KEY}),
            Some(IDEMPOTENCY_KEY),
        ),
        (cron_request(), json!({"If-Match": REQUEST_TAG}), None),
    ] {
        let headers: SetBackupPolicyHeaders = round_trip(headers);
        let mut request = Request::put(format!("/api/v1{route}"))
            .header(header::IF_MATCH, headers.if_match)
            .header(header::CONTENT_TYPE, JSON);
        if let Some(key) = headers.idempotency_key {
            request = request.header("Idempotency-Key", key);
        }
        let request = request
            .body(serde_json::to_vec(&round_trip::<BackupPolicySet>(wire.clone())).unwrap())
            .unwrap();

        assert_eq!(request.method(), Method::PUT);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/backup-policy")
        );
        assert!(request.uri().query().is_none());
        assert_eq!(request.headers()[header::IF_MATCH], REQUEST_TAG);
        assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(
            request
                .headers()
                .get("Idempotency-Key")
                .map(|key| key.to_str().unwrap()),
            expected_key
        );
        assert_eq!(
            serde_json::from_slice::<Value>(request.body()).unwrap(),
            wire
        );
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<SetBackupPolicyPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<SetBackupPolicyPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<SetBackupPolicyHeaders>(&json!({"If-Match": REQUEST_TAG}), &["If-Match"]);
    for headers in [
        json!({"If-Match": "*"}),
        json!({"If-Match": r#"W/"backup-policy-v1""#}),
        json!({"If-Match": REQUEST_TAG, "Idempotency-Key": "k".repeat(256)}),
        json!({"If-Match": REQUEST_TAG, "Idempotency-Key": null}),
    ] {
        assert!(
            serde_json::from_value::<SetBackupPolicyHeaders>(headers.clone()).is_err(),
            "invalid headers {headers}"
        );
    }

    let request_schema = schema("BackupPolicySet");
    let (interval_schema, cron_schema) = schedule_branches(request_schema);
    let required = required_fields(request_schema, 6);
    assert_eq!(required, ["mode", "destination_id"]);
    let interval = interval_request();
    let cron = cron_request();
    for (body, mode) in [(&interval, interval_schema), (&cron, cron_schema)] {
        reject_missing::<BackupPolicySet>(body, &required);
        reject_missing::<BackupPolicySet>(body, &required_fields(mode, 8));
    }
    for (body, field, value) in [
        (&interval, "destination_id", json!("bad-uuid")),
        (&interval, "mode", json!("daily")),
        (&interval, "every_n", json!(0)),
        (&interval, "unit", json!("hour")),
        (&interval, "keep_last", json!(0)),
        (&interval, "start_now", Value::Null),
        (&interval, "cron_expr", json!("0 3 * * 1")),
        (&cron, "every_n", json!(1)),
        (&cron, "unit", json!("day")),
        (&cron, "cron_expr", json!("")),
        (&cron, "extra", json!(true)),
    ] {
        let mut invalid = body.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<BackupPolicySet>(invalid.clone()).is_err(),
            "invalid body {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let workload = json!({"id": ORB, "name": "fixture-orb"});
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
    let policy_schema = schema("BackupPolicy");
    let (interval_schema, cron_schema) = schedule_branches(policy_schema);
    let required = required_fields(policy_schema, 6);
    assert_eq!(
        required,
        [
            "workload",
            "enabled",
            "etag",
            "mode",
            "keep_last",
            "enabled_at",
            "next_run_at"
        ]
    );
    for (policy, mode) in [(&interval, interval_schema), (&cron, cron_schema)] {
        let response = Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, JSON)
            .header(header::ETAG, RESPONSE_TAG)
            .body(serde_json::to_vec(&round_trip::<BackupPolicy>(policy.clone())).unwrap())
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
        assert_eq!(response.headers()[header::ETAG], RESPONSE_TAG);
        assert_eq!(
            &serde_json::from_slice::<Value>(response.body()).unwrap(),
            policy
        );
        reject_missing::<BackupPolicy>(policy, &required);
        reject_missing::<BackupPolicy>(policy, &required_fields(mode, 8));
    }
    reject_missing::<Ref>(&workload, &required_fields(schema("Ref"), 6));
    let mut disabled = interval;
    disabled["enabled"] = json!(false);
    assert!(serde_json::from_value::<BackupPolicy>(disabled).is_err());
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

fn schedule_branches(source: &str) -> (&str, &str) {
    let modes = block(source, 6, "oneOf");
    let (interval, cron) = modes
        .split_once("      - properties:\n          mode:\n            const: cron\n")
        .unwrap();
    assert!(interval.contains("            const: interval\n"));
    assert!(interval.contains("          cron_expr: false\n"));
    assert!(cron.contains("          every_n: false\n"));
    assert!(cron.contains("          unit: false\n"));
    assert_eq!(required_fields(interval, 8), ["every_n", "unit"]);
    assert_eq!(required_fields(cron, 8), ["cron_expr"]);
    (interval, cron)
}

#[test]
fn openapi_declares_set_backup_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let put = block(path, 4, "put");
    assert!(put.starts_with("      operationId: setBackupPolicy\n"));
    assert!(put.contains("      x-min-role: member\n"));
    assert!(put.contains("      x-write: true\n"));

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let put_parameters = optional_block(put, 6, "parameters").unwrap_or_default();
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(put_parameters.lines())
        .collect();
    assert_eq!(parameters.len(), 4);
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("RequiredIfMatch", "If-Match", "header", true),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to PUT along with its own parameters.
        assert!(
            parameters.iter().any(|line| line.trim_start() == reference),
            "missing effective parameter {name}"
        );
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let parameter_schema = block(parameter, 6, "schema");
        assert!(parameter_schema.contains("        type: string\n"));
        let constraint = match component {
            "IdempotencyKey" => "        maxLength: 255\n",
            "RequiredIfMatch" => concat!(r#"        pattern: ^"[\x21\x23-\x7e]+"$"#, "\n"),
            _ => "        format: uuid\n",
        };
        assert!(parameter_schema.contains(constraint));
    }
    let request = block(put, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let content = block(request, 8, "content");
    assert!(block(content, 10, JSON).contains("$ref: '#/components/schemas/BackupPolicySet'"));

    let responses = block(put, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    assert!(block(content, 12, JSON).contains("$ref: '#/components/schemas/BackupPolicy'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
}
