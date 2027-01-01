//! Verify updateAlertPolicy request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/alert-policies/{policy}";
const MERGE_PATCH: &str = "application/merge-patch+json";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const POLICY: &str = "0195fa62-4820-7000-8000-000000000002";
const NAME: &str = "High Orb CPU utilization";
const IF_MATCH: &str = "\"alert-policy-v1\"";
const ETAG: &str = "\"alert-policy-v2\"";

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
struct UpdateAlertPolicyPath {
    project: Uuid,
    policy: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateAlertPolicyHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct AlertPolicyUpdate {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    condition: Option<AlertCondition>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
struct AlertCondition {
    metric: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    aggregation: Option<Aggregation>,
    comparison: Comparison,
    threshold: f64,
    #[serde(deserialize_with = "duration")]
    duration_s: i64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Aggregation {
    Mean,
    Max,
    Min,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Comparison {
    Above,
    Below,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum NotificationChannel {
    Bell,
}

#[derive(Debug, Deserialize, Serialize)]
struct AlertPolicy {
    id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<Uuid>,
    name: String,
    enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    condition: Option<AlertCondition>,
    notify: Vec<NotificationChannel>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    created_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn duration<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
    let seconds = i64::deserialize(deserializer)?;
    if seconds < 60 {
        return Err(D::Error::custom("duration_s must be at least 60 seconds"));
    }
    Ok(seconds)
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

fn alert_policy_update() -> Value {
    json!({
        "name": NAME,
        "condition": {
            "metric": "orb.cpu.utilization",
            "aggregation": "mean",
            "comparison": "above",
            "threshold": 0.85,
            "duration_s": 900
        },
        "enabled": false
    })
}

#[test]
fn request_matches_contract() {
    let path: UpdateAlertPolicyPath = round_trip(json!({"project": PROJECT, "policy": POLICY}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{policy}", &path.policy.0);
    let headers: UpdateAlertPolicyHeaders = round_trip(json!({"If-Match": IF_MATCH}));
    let wire = alert_policy_update();
    let body: AlertPolicyUpdate = round_trip(wire.clone());
    let request = Request::patch(format!("/api/v1{route}"))
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, MERGE_PATCH)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PATCH);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/alert-policies/{POLICY}")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::IF_MATCH], IF_MATCH);
    assert_eq!(request.headers()[header::CONTENT_TYPE], MERGE_PATCH);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateAlertPolicyHeaders>(json!({}));
    round_trip::<AlertPolicyUpdate>(json!({}));
    round_trip::<AlertPolicyUpdate>(json!({"enabled": false}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "policy": POLICY});
    reject_missing::<UpdateAlertPolicyPath>(&path, &["project", "policy"]);
    for field in ["project", "policy"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<UpdateAlertPolicyPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<UpdateAlertPolicyHeaders>(json!({"If-Match": value})).is_err(),
            "invalid If-Match {value}"
        );
    }

    let wire = alert_policy_update();
    let condition = &wire["condition"];
    reject_missing::<AlertCondition>(condition, &required_fields(schema("AlertCondition"), 6));
    assert!(serde_json::from_slice::<AlertPolicyUpdate>(b"").is_err());
    assert!(serde_json::from_value::<AlertPolicyUpdate>(Value::Null).is_err());
    for (field, value) in [
        ("name", json!(42)),
        ("name", Value::Null),
        ("condition", Value::Null),
        ("condition", json!({})),
        ("enabled", json!("true")),
        ("enabled", Value::Null),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<AlertPolicyUpdate>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
    for (field, value) in [
        ("metric", json!(42)),
        ("aggregation", json!("sum")),
        ("aggregation", Value::Null),
        ("comparison", json!("equal")),
        ("threshold", json!("0.85")),
        ("duration_s", json!(59)),
        ("duration_s", json!(60.5)),
    ] {
        let mut invalid = wire.clone();
        invalid["condition"][field] = value;
        assert!(
            serde_json::from_value::<AlertPolicyUpdate>(invalid).is_err(),
            "invalid condition field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let mut wire = alert_policy_update();
    wire["id"] = json!(POLICY);
    wire["project_id"] = json!(PROJECT);
    wire["created_at"] = json!("2026-01-02T03:07:00Z");
    wire["notify"] = json!(["bell"]);
    wire["etag"] = json!(ETAG);
    let policy: AlertPolicy = round_trip(wire.clone());
    let ok = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .header(header::ETAG, policy.etag.as_deref().unwrap())
        .body(serde_json::to_vec(&policy).unwrap())
        .unwrap();

    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(ok.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(ok.headers()[header::ETAG], ETAG);
    assert_eq!(serde_json::from_slice::<Value>(ok.body()).unwrap(), wire);
    reject_missing::<AlertPolicy>(&wire, &required_fields(schema("AlertPolicy"), 6));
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
fn openapi_declares_update_alert_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let patch = block(path, 4, "patch");
    assert!(patch.starts_with("      operationId: updateAlertPolicy\n"));
    assert!(patch.contains("      x-min-role: member\n"));
    assert!(patch.contains("      x-write: true\n"));

    let parameters: Vec<_> = [
        optional_block(path, 4, "parameters"),
        optional_block(patch, 6, "parameters"),
    ]
    .into_iter()
    .flatten()
    .flat_map(str::lines)
    .map(str::trim_start)
    .collect();
    assert_eq!(
        parameters,
        [
            "- $ref: '#/components/parameters/ProjectId'",
            "- $ref: '#/components/parameters/PolicyId'",
            "- $ref: '#/components/parameters/IfMatch'",
        ]
    );
    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    for (component, name) in [("ProjectId", "project"), ("PolicyId", "policy")] {
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: path\n      required: true\n"
        )));
        assert!(
            block(parameter, 6, "schema")
                .starts_with("        type: string\n        format: uuid\n")
        );
    }
    let if_match = block(parameters, 4, "IfMatch");
    assert!(if_match.starts_with("      name: If-Match\n      in: header\n"));
    assert!(!if_match.contains("      required: true\n"));
    assert!(block(if_match, 6, "schema").starts_with("        type: string\n"));

    let request = block(patch, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let request_schema = block(
        block(block(request, 8, "content"), 10, MERGE_PATCH),
        12,
        "schema",
    );
    assert_eq!(
        request_schema.trim(),
        "$ref: '#/components/schemas/AlertPolicyUpdate'"
    );
    let input = schema("AlertPolicyUpdate");
    assert!(input.starts_with("      type: object\n"));
    assert!(optional_block(input, 6, "required").is_none());
    let properties = block(input, 6, "properties");
    assert_eq!(block(properties, 8, "name").trim(), "type: string");
    assert_eq!(
        block(properties, 8, "condition").trim(),
        "$ref: '#/components/schemas/AlertCondition'"
    );
    assert_eq!(block(properties, 8, "enabled").trim(), "type: boolean");
    let condition = schema("AlertCondition");
    assert_eq!(
        required_fields(condition, 6),
        ["metric", "comparison", "threshold", "duration_s"]
    );
    let properties = block(condition, 6, "properties");
    for (field, kind) in [
        ("metric", "string"),
        ("aggregation", "string"),
        ("comparison", "string"),
        ("threshold", "number"),
        ("duration_s", "integer"),
    ] {
        assert!(block(properties, 8, field).starts_with(&format!("          type: {kind}\n")));
    }
    for (field, expected) in [
        (
            "aggregation",
            "          - mean\n          - max\n          - min\n",
        ),
        ("comparison", "          - above\n          - below\n"),
    ] {
        assert_eq!(block(block(properties, 8, field), 10, "enum"), expected);
    }
    assert!(block(properties, 8, "duration_s").contains("          minimum: 60\n"));

    let responses = block(patch, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let response_schema = block(block(block(ok, 10, "content"), 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/AlertPolicy'"
    );
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
    let policy = schema("AlertPolicy");
    assert_eq!(
        required_fields(policy, 6),
        ["id", "name", "enabled", "notify"]
    );
    let properties = block(policy, 6, "properties");
    assert!(
        block(properties, 8, "id").starts_with("          type: string\n          format: uuid\n")
    );
    let condition = block(block(properties, 8, "condition"), 10, "oneOf");
    assert_eq!(
        condition,
        "          - $ref: '#/components/schemas/AlertCondition'\n          - type: 'null'\n"
    );
    let notify = block(properties, 8, "notify");
    assert!(notify.starts_with("          type: array\n"));
    let items = block(notify, 10, "items");
    assert_eq!(
        items,
        "            type: string\n            enum:\n            - bell\n"
    );
}
