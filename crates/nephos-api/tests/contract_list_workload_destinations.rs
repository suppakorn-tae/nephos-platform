//! Verify listWorkloadDestinations request and response fixtures against the API contract.

use axum::http::{Method, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/backup-destinations";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000002";

struct ListWorkloadDestinationsRequest {
    method: Method,
    path: String,
    query: ListWorkloadDestinationsQuery,
    body: Option<()>,
}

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
struct ListWorkloadDestinationsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct ListWorkloadDestinationsQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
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

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

// Mirrors the shared OrderBy pattern ^[a-z_]+( (asc|desc))?$.
fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value.as_str(), None),
    };
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, Serialize)]
struct Ref {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct RefList {
    items: Vec<Ref>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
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
    let path: ListWorkloadDestinationsPath = round_trip(json!({"project": PROJECT}));
    let query = json!({
        "page_size": 50,
        "page_token": "fixture-page",
        "order_by": "name asc"
    });
    let request = ListWorkloadDestinationsRequest {
        method: Method::GET,
        path: format!("/api/v1{}", PATH.replace("{project}", &path.project.0)),
        query: round_trip(query.clone()),
        body: None,
    };

    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/backup-destinations")
    );
    assert!(request.body.is_none());
    assert_eq!(serde_json::to_value(request.query).unwrap(), query);
    for query in [
        json!({}),
        json!({"page_size": 1}),
        json!({"page_size": 500}),
        json!({"order_by": "name"}),
        json!({"order_by": "name desc"}),
    ] {
        round_trip::<ListWorkloadDestinationsQuery>(query);
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    reject_missing::<ListWorkloadDestinationsPath>(&json!({"project": PROJECT}), &["project"]);
    for project in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<ListWorkloadDestinationsPath>(json!({"project": project}))
                .is_err(),
            "invalid project {project}"
        );
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for query in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": null}),
    ] {
        assert!(
            serde_json::from_value::<ListWorkloadDestinationsQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let destination = json!({"id": DESTINATION, "name": "fixture-destination"});
    let page = json!({
        "items": [destination],
        "total_size": 2,
        "next_page_token": "fixture-next-page"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<RefList>(page.clone())).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        page
    );

    let list = block(schema("RefList"), 6, "allOf");
    let (page_ref, items) = list.split_once("      - type: object\n").unwrap();
    assert_eq!(page_ref, "      - $ref: '#/components/schemas/Page'\n");
    let item_property = block(block(items, 8, "properties"), 10, "items");
    assert_eq!(
        item_property,
        "            type: array\n            items:\n              $ref: '#/components/schemas/Ref'\n"
    );
    let item_fields = required_fields(items, 8);
    let page_fields = required_fields(schema("Page"), 6);
    let ref_fields = required_fields(schema("Ref"), 6);
    assert_eq!(item_fields, ["items"]);
    assert_eq!(page_fields, ["total_size"]);
    assert_eq!(ref_fields, ["id", "name"]);
    reject_missing::<RefList>(&page, &item_fields);
    reject_missing::<RefList>(&page, &page_fields);
    reject_missing::<Ref>(&destination, &ref_fields);

    round_trip::<RefList>(json!({"items": [], "total_size": 0}));
    let last_page: RefList =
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
fn openapi_declares_list_workload_destinations_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: listWorkloadDestinations\n"));
    assert!(get.contains("      x-min-role: member\n"));
    assert!(get.contains("      x-write: false\n"));

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let get_parameters = optional_block(get, 6, "parameters").unwrap_or_default();
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(get_parameters.lines())
        .collect();
    assert_eq!(parameters.len(), 4);
    for (component, name, location, required, schema_lines) in [
        (
            "ProjectId",
            "project",
            "path",
            true,
            &["type: string", "format: uuid"][..],
        ),
        (
            "PageSize",
            "page_size",
            "query",
            false,
            &["type: integer", "minimum: 1", "maximum: 500", "default: 50"],
        ),
        ("PageToken", "page_token", "query", false, &["type: string"]),
        (
            "OrderBy",
            "order_by",
            "query",
            false,
            &["type: string", "pattern: ^[a-z_]+( (asc|desc))?$"],
        ),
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
        for expected in schema_lines {
            assert!(
                parameter_schema
                    .lines()
                    .any(|line| line.trim_start() == *expected)
            );
        }
    }
    assert!(optional_block(get, 6, "requestBody").is_none());

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    assert!(block(content, 12, JSON).contains("$ref: '#/components/schemas/RefList'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
}
