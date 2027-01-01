//! Verify queryClusterMetrics request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/metrics/query";
const JSON: &str = "application/json";
const NODE: &str = "0195fa62-4820-7000-8000-000000000001";
const METRIC: &str = "load_1m";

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
    node_ids: Option<Vec<Uuid>>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

#[derive(Debug, Deserialize, Serialize)]
struct MetricResult {
    metric: MetricDescriptor,
    tier: MetricTier,
    alignment_period_s: i64,
    series: Vec<MetricSeries>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    truncated: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum MetricTier {
    Full,
    Hourly,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricDescriptor {
    name: String,
    resource_type: MetricResourceType,
    category: MetricCategory,
    title: String,
    unit: String,
    kind: MetricKind,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum MetricResourceType {
    Orb,
    Spark,
    Cube,
    Volume,
    Node,
    Pool,
    Project,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum MetricCategory {
    Cpu,
    Memory,
    Disk,
    Network,
    Uptime,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum MetricKind {
    Gauge,
    Rate,
    Counter,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricSeries {
    labels: BTreeMap<String, String>,
    points: Vec<(i64, f64)>,
}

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

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn alignment_period<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let period = i64::deserialize(deserializer)?;
    if period < 10 {
        return Err(D::Error::custom("alignment_period_s must be at least 10"));
    }
    Ok(Some(period))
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
        "filter": {"node_ids": [NODE]},
        "alignment_period_s": 60,
        "start": "2026-01-01T00:00:00Z",
        "end": "2026-01-01T00:05:00Z"
    })
}

#[test]
fn request_matches_contract() {
    let wire = metric_query();
    let body: MetricQuery = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{PATH}"))
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(request.uri().path(), "/api/v1/admin/metrics/query");
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<MetricQuery>(json!({
        "metric": METRIC,
        "start": wire["start"],
        "end": wire["end"]
    }));
}

#[test]
fn invalid_requests_are_rejected() {
    let wire = metric_query();
    reject_missing::<MetricQuery>(&wire, &required_fields(schema("MetricQuery"), 6));
    assert!(serde_json::from_slice::<MetricQuery>(b"").is_err());
    assert!(serde_json::from_value::<MetricQuery>(Value::Null).is_err());
    for (field, value) in [
        ("metric", json!(42)),
        ("start", json!(1767225600000_i64)),
        ("end", Value::Null),
        ("filter", json!({"node_ids": ["bad-uuid"]})),
        ("alignment_period_s", json!(9)),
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
            "resource_type": "node",
            "category": "cpu",
            "title": "Load average (1 minute)",
            "unit": "tasks",
            "kind": "gauge"
        },
        "tier": "full",
        "alignment_period_s": 60,
        "series": [{
            "labels": {"node": NODE},
            "points": [[1767225600000_i64, 1.25], [1767225660000_i64, 2.5]]
        }],
        "truncated": false
    });
    let body: MetricResult = round_trip(wire.clone());
    let ok = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(ok.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(serde_json::from_slice::<Value>(ok.body()).unwrap(), wire);
    reject_missing::<MetricResult>(&wire, &required_fields(schema("MetricResult"), 6));
    reject_missing::<MetricDescriptor>(
        &wire["metric"],
        &required_fields(schema("MetricDescriptor"), 6),
    );
    reject_missing::<MetricSeries>(
        &wire["series"][0],
        &required_fields(schema("MetricSeries"), 6),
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
fn openapi_declares_query_cluster_metrics_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: queryClusterMetrics\n"));
    assert!(post.contains("      x-min-role: admin\n"));
    assert!(post.contains("      x-write: false\n"));
    assert!(optional_block(path, 4, "parameters").is_none());
    assert!(optional_block(post, 6, "parameters").is_none());

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(
        block(block(request, 8, "content"), 10, JSON)
            .contains("$ref: '#/components/schemas/MetricQuery'")
    );
    assert_eq!(
        required_fields(schema("MetricQuery"), 6),
        ["metric", "start", "end"]
    );

    let responses = block(post, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(
        block(block(ok, 10, "content"), 12, JSON)
            .contains("$ref: '#/components/schemas/MetricResult'")
    );
    assert_eq!(
        required_fields(schema("MetricResult"), 6),
        ["metric", "tier", "alignment_period_s", "series"]
    );
}
