//! Verify createDashboard request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/dashboards";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DASHBOARD: &str = "0195fa62-4820-7000-8000-000000000002";
const KEY: &str = "0195fa62-4820-7000-8000-000000000003";
const NAME: &str = "Compute overview";
const ETAG: &str = "\"dashboard-v1\"";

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

#[derive(Debug, Deserialize, Serialize)]
struct CreateDashboardPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateDashboardHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardCreate {
    #[serde(deserialize_with = "dashboard_name")]
    name: String,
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

fn dashboard_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let name = String::deserialize(deserializer)?;
    if !(1..=100).contains(&name.chars().count()) {
        return Err(D::Error::custom(
            "dashboard name must contain 1 to 100 characters",
        ));
    }
    Ok(name)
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

fn dashboard_create() -> Value {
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
    let path: CreateDashboardPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let headers: CreateDashboardHeaders = round_trip(json!({"Idempotency-Key": KEY}));
    let wire = dashboard_create();
    let body: DashboardCreate = round_trip(wire.clone());
    let request = Request::post(format!("/api/v1{route}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/dashboards")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<CreateDashboardHeaders>(json!({}));
    round_trip::<DashboardCreate>(json!({"name": "x", "charts": []}));
    round_trip::<DashboardCreate>(json!({"name": "x".repeat(100)}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT});
    reject_missing::<CreateDashboardPath>(&path, &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<CreateDashboardPath>(json!({"project": value})).is_err(),
            "invalid project {value}"
        );
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!("x".repeat(256)), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<CreateDashboardHeaders>(json!({"Idempotency-Key": value}))
                .is_err(),
            "invalid Idempotency-Key {value}"
        );
    }

    let wire = dashboard_create();
    reject_missing::<DashboardCreate>(&wire, &required_fields(schema("DashboardCreate"), 6));
    let chart = &wire["charts"][0];
    reject_missing::<DashboardChart>(chart, &required_fields(schema("DashboardChart"), 6));
    reject_missing::<MetricQuery>(&chart["query"], &required_fields(schema("MetricQuery"), 6));
    assert!(serde_json::from_slice::<DashboardCreate>(b"").is_err());
    assert!(serde_json::from_value::<DashboardCreate>(Value::Null).is_err());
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
            serde_json::from_value::<DashboardCreate>(invalid).is_err(),
            "invalid body field {field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let mut wire = dashboard_create();
    wire["id"] = json!(DASHBOARD);
    wire["project_id"] = json!(PROJECT);
    wire["created_at"] = json!("2026-01-02T03:07:00Z");
    wire["updated_at"] = json!("2026-01-02T03:07:00Z");
    wire["etag"] = json!(ETAG);
    let dashboard: Dashboard = round_trip(wire.clone());
    let created = Response::builder()
        .status(StatusCode::CREATED)
        .header(header::CONTENT_TYPE, JSON)
        .header(
            header::LOCATION,
            format!(
                "/api/v1/projects/{}/dashboards/{}",
                dashboard.project_id.0, dashboard.id.0
            ),
        )
        .header(header::ETAG, dashboard.etag.as_deref().unwrap())
        .body(serde_json::to_vec(&dashboard).unwrap())
        .unwrap();

    assert_eq!(created.status(), StatusCode::CREATED);
    assert_eq!(created.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        created.headers()[header::LOCATION],
        format!("/api/v1/projects/{PROJECT}/dashboards/{DASHBOARD}")
    );
    assert_eq!(created.headers()[header::ETAG], ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(created.body()).unwrap(),
        wire
    );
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
fn openapi_declares_create_dashboard_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: createDashboard\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));

    let parameters: Vec<_> = [
        optional_block(path, 4, "parameters"),
        optional_block(post, 6, "parameters"),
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
            "- $ref: '#/components/parameters/IdempotencyKey'",
        ]
    );
    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    let project = block(parameters, 4, "ProjectId");
    assert!(project.starts_with("      name: project\n      in: path\n      required: true\n"));
    assert!(
        block(project, 6, "schema").starts_with("        type: string\n        format: uuid\n")
    );
    let key = block(parameters, 4, "IdempotencyKey");
    assert!(key.starts_with("      name: Idempotency-Key\n      in: header\n"));
    assert!(!key.contains("      required: true\n"));
    assert!(block(key, 6, "schema").starts_with("        type: string\n        maxLength: 255\n"));

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let request_schema = block(block(block(request, 8, "content"), 10, JSON), 12, "schema");
    assert_eq!(
        request_schema.trim(),
        "$ref: '#/components/schemas/DashboardCreate'"
    );
    let input = schema("DashboardCreate");
    assert_eq!(required_fields(input, 6), ["name"]);
    let name = block(block(input, 6, "properties"), 8, "name");
    assert!(
        name.starts_with(
            "          type: string\n          minLength: 1\n          maxLength: 100\n"
        )
    );

    let responses = block(post, 6, "responses");
    let created = block(responses, 8, &format!("'{}'", StatusCode::CREATED.as_u16()));
    let response_schema = block(block(block(created, 10, "content"), 12, JSON), 14, "schema");
    assert_eq!(
        response_schema.trim(),
        "$ref: '#/components/schemas/Dashboard'"
    );
    let headers = block(created, 10, "headers");
    assert!(block(headers, 12, "Location").contains("$ref: '#/components/headers/Location'"));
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
