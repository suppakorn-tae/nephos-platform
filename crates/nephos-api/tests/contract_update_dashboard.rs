//! Verify updateDashboard request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/dashboards/{dashboard}";
const MERGE_PATCH: &str = "application/merge-patch+json";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DASHBOARD: &str = "0195fa62-4820-7000-8000-000000000002";
const NAME: &str = "Compute capacity";
const IF_MATCH: &str = "\"dashboard-v1\"";
const ETAG: &str = "\"dashboard-v2\"";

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
struct UpdateDashboardPath {
    project: Uuid,
    dashboard: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateDashboardHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardUpdate {
    #[serde(
        default,
        deserialize_with = "dashboard_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    charts: Option<Vec<DashboardChart>>,
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardChart {
    query: MetricQuery,
}

#[derive(Debug, Deserialize, Serialize)]
struct MetricQuery {
    metric: String,
    start: String,
    end: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct Dashboard {
    id: Uuid,
    project_id: Uuid,
    name: String,
    charts: Vec<DashboardChart>,
    created_at: String,
    updated_at: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn dashboard_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let name = String::deserialize(deserializer)?;
    if !(1..=100).contains(&name.chars().count()) {
        return Err(D::Error::custom(
            "dashboard name must contain 1 to 100 characters",
        ));
    }
    Ok(Some(name))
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

fn dashboard_update() -> Value {
    json!({
        "name": NAME,
        "charts": [{
            "query": {
                "metric": "orb.cpu.utilization",
                "start": "2026-01-02T03:04:00Z",
                "end": "2026-01-02T03:06:00Z"
            }
        }]
    })
}

#[test]
fn request_matches_contract() {
    let path: UpdateDashboardPath = round_trip(json!({"project": PROJECT, "dashboard": DASHBOARD}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{dashboard}", &path.dashboard.0);
    let headers: UpdateDashboardHeaders = round_trip(json!({"If-Match": IF_MATCH}));
    let wire = dashboard_update();
    let body: DashboardUpdate = round_trip(wire.clone());
    let request = Request::patch(format!("/api/v1{route}"))
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, MERGE_PATCH)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PATCH);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/dashboards/{DASHBOARD}")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::IF_MATCH], IF_MATCH);
    assert_eq!(request.headers()[header::CONTENT_TYPE], MERGE_PATCH);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateDashboardHeaders>(json!({}));
    round_trip::<DashboardUpdate>(json!({}));
    round_trip::<DashboardUpdate>(json!({"charts": []}));
    round_trip::<DashboardUpdate>(json!({"name": "x".repeat(100)}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "dashboard": DASHBOARD});
    reject_missing::<UpdateDashboardPath>(&path, &["project", "dashboard"]);
    for field in ["project", "dashboard"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<UpdateDashboardPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<UpdateDashboardHeaders>(json!({"If-Match": value})).is_err(),
            "invalid If-Match {value}"
        );
    }

    let wire = dashboard_update();
    let chart = &wire["charts"][0];
    reject_missing::<DashboardChart>(chart, &required_fields(schema("DashboardChart"), 6));
    reject_missing::<MetricQuery>(&chart["query"], &required_fields(schema("MetricQuery"), 6));
    assert!(serde_json::from_slice::<DashboardUpdate>(b"").is_err());
    assert!(serde_json::from_value::<DashboardUpdate>(Value::Null).is_err());
    for (field, value) in [
        ("name", json!("")),
        ("name", json!("x".repeat(101))),
        ("name", json!(42)),
        ("name", Value::Null),
        ("charts", Value::Null),
        ("charts", json!({})),
        ("charts", json!([{}])),
    ] {
        let mut invalid = wire.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<DashboardUpdate>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let mut wire = dashboard_update();
    wire["id"] = json!(DASHBOARD);
    wire["project_id"] = json!(PROJECT);
    wire["created_at"] = json!("2026-01-02T03:07:00Z");
    wire["updated_at"] = json!("2026-01-02T03:08:00Z");
    wire["etag"] = json!(ETAG);
    let dashboard: Dashboard = round_trip(wire.clone());
    let ok = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .header(header::ETAG, dashboard.etag.as_deref().unwrap())
        .body(serde_json::to_vec(&dashboard).unwrap())
        .unwrap();

    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(ok.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(ok.headers()[header::ETAG], ETAG);
    assert_eq!(serde_json::from_slice::<Value>(ok.body()).unwrap(), wire);
    reject_missing::<Dashboard>(&wire, &required_fields(schema("Dashboard"), 6));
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
fn openapi_declares_update_dashboard_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let patch = block(path, 4, "patch");
    assert!(patch.starts_with("      operationId: updateDashboard\n"));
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
            "- $ref: '#/components/parameters/DashboardId'",
            "- $ref: '#/components/parameters/IfMatch'",
        ]
    );
    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    for (component, name) in [("ProjectId", "project"), ("DashboardId", "dashboard")] {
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
        "$ref: '#/components/schemas/DashboardUpdate'"
    );
    let input = schema("DashboardUpdate");
    assert!(input.starts_with("      type: object\n"));
    assert!(optional_block(input, 6, "required").is_none());
    let name = block(block(input, 6, "properties"), 8, "name");
    assert!(
        name.starts_with(
            "          type: string\n          minLength: 1\n          maxLength: 100\n"
        )
    );

    let responses = block(patch, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let response_schema = block(block(block(ok, 10, "content"), 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/Dashboard'"
    );
    let headers = block(ok, 10, "headers");
    assert!(block(headers, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
    let dashboard = schema("Dashboard");
    assert_eq!(
        required_fields(dashboard, 6),
        [
            "id",
            "project_id",
            "name",
            "charts",
            "created_at",
            "updated_at"
        ]
    );
    for shape in [input, dashboard] {
        let charts = block(block(shape, 6, "properties"), 8, "charts");
        assert!(charts.starts_with("          type: array\n"));
        assert_eq!(
            block(charts, 10, "items").trim(),
            "$ref: '#/components/schemas/DashboardChart'"
        );
    }
    let chart = schema("DashboardChart");
    assert_eq!(required_fields(chart, 6), ["query"]);
    assert_eq!(
        block(block(chart, 6, "properties"), 8, "query").trim(),
        "$ref: '#/components/schemas/MetricQuery'"
    );
    assert_eq!(
        required_fields(schema("MetricQuery"), 6),
        ["metric", "start", "end"]
    );
}
