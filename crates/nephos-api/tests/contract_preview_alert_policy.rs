//! Verify previewAlertPolicy request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/alert-policies/preview";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const METRIC: &str = "orb.cpu.utilization";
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
struct PreviewAlertPolicyPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct AlertCondition {
    metric: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    filter: Option<AlertFilter>,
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
struct AlertFilter {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resource_ids: Option<Vec<Uuid>>,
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
struct PolicyPreview {
    would_have_tripped: i64,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    series: Option<Vec<MetricSeries>>,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricSeries {
    labels: BTreeMap<String, String>,
    points: Vec<(i64, f64)>,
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

fn alert_condition() -> Value {
    json!({
        "metric": METRIC,
        "filter": {"resource_ids": [ORB]},
        "aggregation": "mean",
        "comparison": "above",
        "threshold": 0.85,
        "duration_s": 900
    })
}

#[test]
fn request_matches_contract() {
    let path: PreviewAlertPolicyPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let wire = alert_condition();
    let body: AlertCondition = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{route}"))
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/alert-policies/preview")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<AlertCondition>(json!({
        "metric": METRIC,
        "comparison": "below",
        "threshold": 0.85,
        "duration_s": 60
    }));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT});
    reject_missing::<PreviewAlertPolicyPath>(&path, &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<PreviewAlertPolicyPath>(json!({"project": value})).is_err(),
            "invalid project {value}"
        );
    }
}

#[test]
fn invalid_requests_are_rejected() {
    let wire = alert_condition();
    reject_missing::<AlertCondition>(&wire, &required_fields(schema("AlertCondition"), 6));
    assert!(serde_json::from_slice::<AlertCondition>(b"").is_err());
    assert!(serde_json::from_value::<AlertCondition>(Value::Null).is_err());
    for (field, value) in [
        ("metric", json!(42)),
        ("aggregation", json!("sum")),
        ("aggregation", Value::Null),
        ("comparison", json!("equal")),
        ("threshold", json!("0.85")),
        ("filter", Value::Null),
        ("filter", json!({"resource_ids": ["bad-uuid"]})),
        ("duration_s", json!(59)),
        ("duration_s", json!(60.5)),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<AlertCondition>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "would_have_tripped": 1,
        "series": [{
            "labels": {},
            "points": [[1767323040000_i64, 0.9], [1767323940000_i64, 0.95]]
        }]
    });
    let body: PolicyPreview = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );
    reject_missing::<PolicyPreview>(&wire, &required_fields(schema("PolicyPreview"), 6));
    reject_missing::<MetricSeries>(
        &wire["series"][0],
        &required_fields(schema("MetricSeries"), 6),
    );

    round_trip::<PolicyPreview>(json!({"would_have_tripped": 0}));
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
fn openapi_declares_preview_alert_policy_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: previewAlertPolicy\n"));
    assert!(post.contains("      x-min-role: viewer\n"));
    assert!(post.contains("      x-write: false\n"));

    let parameters: Vec<_> = [
        optional_block(path, 4, "parameters"),
        optional_block(post, 6, "parameters"),
    ]
    .into_iter()
    .flatten()
    .flat_map(str::lines)
    .map(str::trim_start)
    .collect();
    assert_eq!(parameters, ["- $ref: '#/components/parameters/ProjectId'"]);
    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let project = block(components, 4, "ProjectId");
    assert!(project.starts_with("      name: project\n      in: path\n      required: true\n"));
    assert!(
        block(project, 6, "schema").starts_with("        type: string\n        format: uuid\n")
    );

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let request_schema = block(block(block(request, 8, "content"), 10, JSON), 12, "schema");
    assert_eq!(
        request_schema.trim(),
        "$ref: '#/components/schemas/AlertCondition'"
    );
    let condition = schema("AlertCondition");
    assert_eq!(
        required_fields(condition, 6),
        ["metric", "comparison", "threshold", "duration_s"]
    );
    let properties = block(condition, 6, "properties");
    for (field, kind) in [
        ("metric", "string"),
        ("filter", "object"),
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

    let filter = block(properties, 8, "filter");
    let resource_ids = block(block(filter, 10, "properties"), 12, "resource_ids");
    assert!(resource_ids.starts_with("              type: array\n"));
    assert!(
        block(resource_ids, 14, "items")
            .starts_with("                type: string\n                format: uuid\n")
    );

    let responses = block(post, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let response_schema = block(block(block(ok, 10, "content"), 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/PolicyPreview'"
    );
    let preview = schema("PolicyPreview");
    assert_eq!(required_fields(preview, 6), ["would_have_tripped"]);
    let properties = block(preview, 6, "properties");
    assert_eq!(
        block(properties, 8, "would_have_tripped").trim(),
        "type: integer"
    );
    let series = block(properties, 8, "series");
    assert!(series.starts_with("          type: array\n"));
    assert_eq!(
        block(series, 10, "items").trim(),
        "$ref: '#/components/schemas/MetricSeries'"
    );
    assert_eq!(
        required_fields(schema("MetricSeries"), 6),
        ["labels", "points"]
    );
}
