//! Verify listDashboards request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/dashboards";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DASHBOARD: &str = "0195fa62-4820-7000-8000-000000000002";
const ACCOUNT: &str = "0195fa62-4820-7000-8000-000000000005";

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
struct ListDashboardsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct ListDashboardsQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    page_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "order_by",
        skip_serializing_if = "Option::is_none"
    )]
    order_by: Option<String>,
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u16>, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("expected page_size from 1 to 500"));
    }
    Ok(Some(value))
}

fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let field = value
        .strip_suffix(" asc")
        .or_else(|| value.strip_suffix(" desc"))
        .unwrap_or(&value);
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardList {
    items: Vec<Dashboard>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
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
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct DashboardChart {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    title: Option<String>,
    query: MetricQuery,
    #[serde(
        default,
        deserialize_with = "present",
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
    let path: ListDashboardsPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let query: ListDashboardsQuery = round_trip(json!({
        "page_size": 1,
        "page_token": "fixture-page-2",
        "order_by": "name desc"
    }));
    let wire_query = format!(
        "page_size={}&page_token={}&order_by={}",
        query.page_size.unwrap(),
        query.page_token.unwrap(),
        query.order_by.unwrap().replace(' ', "%20")
    );
    let request = Request::get(format!("/api/v1{route}?{wire_query}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/dashboards")
    );
    assert_eq!(
        request.uri().query().unwrap(),
        "page_size=1&page_token=fixture-page-2&order_by=name%20desc"
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());

    round_trip::<ListDashboardsQuery>(json!({}));
    round_trip::<ListDashboardsQuery>(json!({"page_size": 500}));
}

#[test]
fn invalid_requests_are_rejected() {
    let path = json!({"project": PROJECT});
    reject_missing::<ListDashboardsPath>(&path, &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<ListDashboardsPath>(json!({"project": value})).is_err(),
            "invalid project {value}"
        );
    }

    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "1"}),
        json!({"page_token": null}),
        json!({"order_by": "name sideways"}),
    ] {
        assert!(
            serde_json::from_value::<ListDashboardsQuery>(invalid.clone()).is_err(),
            "accepted invalid query {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let page = json!({
        "items": [{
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
            "updated_at": "2026-01-03T03:04:05Z"
        }],
        "total_size": 3,
        "next_page_token": "fixture-page-3"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<DashboardList>(page.clone())).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        page
    );

    let list = block(schema("DashboardList"), 6, "allOf");
    reject_missing::<DashboardList>(&page, &required_fields(list, 8));
    reject_missing::<DashboardList>(&page, &required_fields(schema("Page"), 6));
    let dashboard = &page["items"][0];
    reject_missing::<Dashboard>(dashboard, &required_fields(schema("Dashboard"), 6));
    let chart = &dashboard["charts"][0];
    reject_missing::<DashboardChart>(chart, &required_fields(schema("DashboardChart"), 6));
    reject_missing::<MetricQuery>(&chart["query"], &required_fields(schema("MetricQuery"), 6));
    reject_missing::<Ref>(&dashboard["created_by"], &required_fields(schema("Ref"), 6));

    round_trip::<DashboardList>(json!({"items": [], "total_size": 0}));
    let last_page: DashboardList =
        serde_json::from_value(json!({"items": [], "total_size": 0, "next_page_token": null}))
            .unwrap();
    assert!(last_page.next_page_token.is_none());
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
fn openapi_declares_list_dashboards_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: listDashboards\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(optional_block(get, 6, "requestBody").is_none());

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let parameters: Vec<_> = [
        optional_block(path, 4, "parameters"),
        optional_block(get, 6, "parameters"),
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
            "- $ref: '#/components/parameters/PageSize'",
            "- $ref: '#/components/parameters/PageToken'",
            "- $ref: '#/components/parameters/OrderBy'",
        ]
    );
    let project = block(components, 4, "ProjectId");
    assert!(project.starts_with("      name: project\n      in: path\n      required: true\n"));
    assert!(
        block(project, 6, "schema").starts_with("        type: string\n        format: uuid\n")
    );
    for (component, name, schema_lines) in [
        (
            "PageSize",
            "page_size",
            &["type: integer", "minimum: 1", "maximum: 500", "default: 50"][..],
        ),
        ("PageToken", "page_token", &["type: string"]),
        (
            "OrderBy",
            "order_by",
            &["type: string", "pattern: ^[a-z_]+( (asc|desc))?$"],
        ),
    ] {
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: query\n")));
        assert!(!parameter.contains("      required: true\n"));
        let parameter_schema = block(parameter, 6, "schema");
        for line in schema_lines {
            assert!(
                parameter_schema.contains(&format!("        {line}\n")),
                "missing {name} schema entry {line}"
            );
        }
    }

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    assert_eq!(
        response_schema,
        "                $ref: '#/components/schemas/DashboardList'\n"
    );
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let list = block(schema("DashboardList"), 6, "allOf");
    assert!(list.contains("      - $ref: '#/components/schemas/Page'\n"));
    let items = block(block(list, 8, "properties"), 10, "items");
    assert!(items.starts_with("            type: array\n"));
    assert_eq!(
        block(items, 12, "items"),
        "              $ref: '#/components/schemas/Dashboard'\n"
    );
    assert_eq!(required_fields(list, 8), ["items"]);
    assert_eq!(required_fields(schema("Page"), 6), ["total_size"]);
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
    let charts = block(block(dashboard, 6, "properties"), 8, "charts");
    assert!(charts.starts_with("          type: array\n"));
    assert_eq!(
        block(charts, 10, "items").trim(),
        "$ref: '#/components/schemas/DashboardChart'"
    );
    let chart = schema("DashboardChart");
    assert_eq!(required_fields(chart, 6), ["query"]);
    assert_eq!(
        block(block(chart, 6, "properties"), 8, "query").trim(),
        "$ref: '#/components/schemas/MetricQuery'"
    );
}
