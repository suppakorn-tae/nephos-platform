//! Verify getDashboard request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/dashboards/{dashboard}";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DASHBOARD: &str = "0195fa62-4820-7000-8000-000000000002";
const ACCOUNT: &str = "0195fa62-4820-7000-8000-000000000005";
const REQUEST_TAG: &str = "\"dashboard-v1\"";
const RESPONSE_TAG: &str = "\"dashboard-v2\"";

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
struct GetDashboardPath {
    project: Uuid,
    dashboard: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct GetDashboardHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Dashboard {
    id: Uuid,
    project_id: Uuid,
    name: String,
    charts: Vec<DashboardChart>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    updated_at: String,
    #[serde(
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardChart {
    #[serde(
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    title: Option<String>,
    query: MetricQuery,
    #[serde(
        default,
        deserialize_with = "optional_string",
        skip_serializing_if = "Option::is_none"
    )]
    range: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricQuery {
    metric: String,
    start: String,
    end: String,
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
    let path: GetDashboardPath = round_trip(json!({"project": PROJECT, "dashboard": DASHBOARD}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{dashboard}", &path.dashboard.0);
    for (wire, expected_tag) in [
        (json!({"If-None-Match": REQUEST_TAG}), Some(REQUEST_TAG)),
        (json!({}), None),
    ] {
        let headers: GetDashboardHeaders = round_trip(wire);
        let mut request = Request::get(format!("/api/v1{route}"));
        if let Some(tag) = headers.if_none_match {
            request = request.header(header::IF_NONE_MATCH, tag);
        }
        let request = request.body(Vec::<u8>::new()).unwrap();

        assert_eq!(request.method(), Method::GET);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/dashboards/{DASHBOARD}")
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
    let path = json!({"project": PROJECT, "dashboard": DASHBOARD});
    reject_missing::<GetDashboardPath>(&path, &["project", "dashboard"]);
    for field in ["project", "dashboard"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<GetDashboardPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<GetDashboardHeaders>(json!({"If-None-Match": value})).is_err(),
            "invalid If-None-Match {value}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let dashboard = json!({
        "id": DASHBOARD,
        "project_id": PROJECT,
        "name": "Fixture CPU dashboard",
        "charts": [{
            "title": "Orb CPU utilization",
            "query": {
                "metric": "orb.cpu.utilization",
                "start": "2026-01-01T00:00:00Z",
                "end": "2026-01-02T00:00:00Z"
            },
            "range": "24h"
        }],
        "created_by": {"id": ACCOUNT, "name": "fixture-creator"},
        "created_at": "2026-01-02T03:04:05Z",
        "updated_at": "2026-01-03T03:04:05Z",
        "etag": RESPONSE_TAG
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .header(header::ETAG, RESPONSE_TAG)
        .body(serde_json::to_vec(&round_trip::<Dashboard>(dashboard.clone())).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(response.headers()[header::ETAG], RESPONSE_TAG);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        dashboard
    );
    reject_missing::<Dashboard>(&dashboard, &required_fields(schema("Dashboard"), 6));
    let chart = &dashboard["charts"][0];
    reject_missing::<DashboardChart>(chart, &required_fields(schema("DashboardChart"), 6));
    reject_missing::<MetricQuery>(&chart["query"], &required_fields(schema("MetricQuery"), 6));
    reject_missing::<Ref>(&dashboard["created_by"], &required_fields(schema("Ref"), 6));

    round_trip::<Dashboard>(json!({
        "id": "0195fa62-4820-7000-8000-000000000006",
        "project_id": "0195fa62-4820-7000-8000-000000000007",
        "name": "Fixture empty dashboard",
        "charts": [],
        "created_at": "2026-02-01T00:00:00Z",
        "updated_at": "2026-02-01T00:00:00Z"
    }));

    let not_modified = Response::builder()
        .status(StatusCode::NOT_MODIFIED)
        .body(Vec::<u8>::new())
        .unwrap();
    assert_eq!(not_modified.status(), StatusCode::NOT_MODIFIED);
    assert!(!not_modified.headers().contains_key(header::CONTENT_TYPE));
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
    block(block(CONTRACT, 2, "schemas"), 4, name)
}

fn required_fields(source: &str, indent: usize) -> Vec<&str> {
    let item = format!("{:indent$}- ", "");
    block(source, indent, "required")
        .lines()
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_get_dashboard_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: getDashboard\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));

    let components = block(CONTRACT, 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let get_parameters = optional_block(get, 6, "parameters").unwrap_or_default();
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("DashboardId", "dashboard", "path", true),
        ("IfNoneMatch", "If-None-Match", "header", false),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to GET along with its own parameters.
        assert!(
            path_parameters
                .lines()
                .chain(get_parameters.lines())
                .any(|line| line.trim_start() == reference),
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
    assert!(block(content, 12, JSON).contains("$ref: '#/components/schemas/Dashboard'"));
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));

    let not_modified = block(
        responses,
        8,
        &format!("'{}'", StatusCode::NOT_MODIFIED.as_u16()),
    );
    assert!(not_modified.contains("$ref: '#/components/responses/NotModified'"));
    let not_modified = block(block(CONTRACT, 2, "responses"), 4, "NotModified");
    assert!(optional_block(not_modified, 6, "content").is_none());
}
