//! Verify queryMetrics request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/metrics/query";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const METRIC: &str = "orb.cpu.utilization";
const START: &str = "2026-01-02T03:04:00Z";
const END: &str = "2026-01-02T03:06:00Z";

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
struct QueryMetricsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricQuery {
    metric: String,
    start: String,
    end: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    filter: Option<MetricFilter>,
    #[serde(
        default,
        deserialize_with = "alignment_period",
        skip_serializing_if = "Option::is_none"
    )]
    alignment_period_s: Option<i64>,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricFilter {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resource_ids: Option<Vec<Uuid>>,
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn alignment_period<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let seconds = i64::deserialize(deserializer)?;
    if seconds < 10 {
        return Err(D::Error::custom("expected at least 10 seconds"));
    }
    Ok(Some(seconds))
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricResult {
    metric: MetricDescriptor,
    tier: MetricTier,
    alignment_period_s: i64,
    series: Vec<MetricSeries>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum MetricTier {
    Full,
    Hourly,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricDescriptor {
    name: String,
    resource_type: String,
    category: String,
    title: String,
    unit: String,
    kind: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricSeries {
    labels: BTreeMap<String, String>,
    points: Vec<(i64, f64)>,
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

fn metric_query() -> Value {
    json!({
        "metric": METRIC,
        "start": START,
        "end": END,
        "filter": {"resource_ids": [ORB]},
        "alignment_period_s": 60
    })
}

#[test]
fn request_matches_contract() {
    let path: QueryMetricsPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let wire = metric_query();
    let body: MetricQuery = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{route}"))
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/metrics/query")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<MetricQuery>(json!({"metric": METRIC, "start": START, "end": END}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT});
    reject_missing::<QueryMetricsPath>(&path, &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<QueryMetricsPath>(json!({"project": value})).is_err(),
            "invalid project {value}"
        );
    }
}

#[test]
fn invalid_requests_are_rejected() {
    let wire = metric_query();
    reject_missing::<MetricQuery>(&wire, &required_fields(schema("MetricQuery"), 6));
    assert!(serde_json::from_slice::<MetricQuery>(b"").is_err());
    assert!(serde_json::from_value::<MetricQuery>(Value::Null).is_err());
    for (field, value) in [
        ("metric", json!(42)),
        ("start", json!(false)),
        ("end", Value::Null),
        ("filter", Value::Null),
        ("filter", json!({"resource_ids": ["bad-uuid"]})),
        ("alignment_period_s", json!(9)),
        ("alignment_period_s", json!("60")),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<MetricQuery>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "metric": {
            "name": METRIC,
            "resource_type": "orb",
            "category": "cpu",
            "title": "CPU utilization",
            "unit": "%",
            "kind": "gauge"
        },
        "tier": "full",
        "alignment_period_s": 60,
        "series": [{
            "labels": {},
            "points": [[1767323040000_i64, 12.5], [1767323100000_i64, 25.25]]
        }]
    });
    let body: MetricResult = round_trip(wire.clone());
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
    reject_missing::<MetricResult>(&wire, &required_fields(schema("MetricResult"), 6));
    reject_missing::<MetricDescriptor>(
        &wire["metric"],
        &required_fields(schema("MetricDescriptor"), 6),
    );
    reject_missing::<MetricSeries>(
        &wire["series"][0],
        &required_fields(schema("MetricSeries"), 6),
    );

    let mut empty = wire;
    empty["series"] = json!([]);
    round_trip::<MetricResult>(empty);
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
fn openapi_declares_query_metrics_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: queryMetrics\n"));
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
        "$ref: '#/components/schemas/MetricQuery'"
    );
    let query = schema("MetricQuery");
    assert_eq!(required_fields(query, 6), ["metric", "start", "end"]);
    let properties = block(query, 6, "properties");
    for field in ["start", "end"] {
        assert!(block(properties, 8, field).contains("          format: date-time\n"));
    }
    assert!(block(properties, 8, "alignment_period_s").contains("          minimum: 10\n"));

    let responses = block(post, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let response_schema = block(block(block(ok, 10, "content"), 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/MetricResult'"
    );
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
    let result = schema("MetricResult");
    assert_eq!(
        required_fields(result, 6),
        ["metric", "tier", "alignment_period_s", "series"]
    );
    let properties = block(result, 6, "properties");
    assert_eq!(
        block(properties, 8, "metric").trim(),
        "$ref: '#/components/schemas/MetricDescriptor'"
    );
    assert_eq!(
        block(block(properties, 8, "series"), 10, "items").trim(),
        "$ref: '#/components/schemas/MetricSeries'"
    );
    assert_eq!(
        required_fields(schema("MetricDescriptor"), 6),
        ["name", "resource_type", "category", "title", "unit", "kind"]
    );
    assert_eq!(
        required_fields(schema("MetricSeries"), 6),
        ["labels", "points"]
    );
}
