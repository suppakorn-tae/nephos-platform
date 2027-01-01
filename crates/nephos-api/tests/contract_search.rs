//! Verify search request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/search";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";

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
struct SearchQuery {
    #[serde(deserialize_with = "search_term")]
    q: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    project: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "limit",
        skip_serializing_if = "Option::is_none"
    )]
    limit: Option<u16>,
}

fn search_term<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !(1..=128).contains(&value.chars().count()) {
        return Err(D::Error::custom(
            "expected q to contain 1 to 128 characters",
        ));
    }
    Ok(value)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn limit<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u16>, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if !(1..=50).contains(&value) {
        return Err(D::Error::custom("expected limit from 1 to 50"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, Serialize)]
struct SearchResponse {
    hits: Vec<SearchHit>,
}

#[derive(Debug, Deserialize, Serialize)]
struct SearchHit {
    #[serde(rename = "type")]
    hit_type: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    id: Option<Option<String>>,
    name: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    project: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    subtitle: Option<Option<String>>,
    link: String,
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
    let query: SearchQuery = round_trip(json!({
        "q": "fixture orb",
        "project": PROJECT,
        "limit": 20
    }));
    let wire_query = format!(
        "q={}&project={}&limit={}",
        query.q.replace(' ', "%20"),
        query.project.unwrap().0,
        query.limit.unwrap()
    );
    let request = Request::get(format!("/api/v1{PATH}?{wire_query}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(request.uri().path(), "/api/v1/search");
    assert_eq!(
        request.uri().query().unwrap(),
        format!("q=fixture%20orb&project={PROJECT}&limit=20")
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());

    round_trip::<SearchQuery>(json!({"q": "x"}));
    round_trip::<SearchQuery>(json!({"q": "é".repeat(128), "limit": 1}));
    round_trip::<SearchQuery>(json!({"q": "fixture", "limit": 50}));
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<SearchQuery>(&json!({"q": "fixture", "project": PROJECT}), &["q"]);
    for invalid in [
        json!({"q": ""}),
        json!({"q": "x".repeat(129)}),
        json!({"q": 42}),
        json!({"q": null}),
        json!({"q": "fixture", "project": "bad-uuid"}),
        json!({"q": "fixture", "project": null}),
        json!({"q": "fixture", "limit": 0}),
        json!({"q": "fixture", "limit": 51}),
        json!({"q": "fixture", "limit": "20"}),
        json!({"q": "fixture", "limit": null}),
    ] {
        assert!(
            serde_json::from_value::<SearchQuery>(invalid.clone()).is_err(),
            "accepted invalid query {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let results = json!({
        "hits": [{
            "type": "orb",
            "id": ORB,
            "name": "Fixture orb",
            "project": {"id": PROJECT, "name": "Fixture project"},
            "subtitle": "Orb · n1.large · fixture-node · Unknown",
            "link": format!("/orbs?project={PROJECT}&id={ORB}")
        }]
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<SearchResponse>(results.clone())).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        results
    );

    reject_missing::<SearchResponse>(&results, &required_fields(response_schema(), 16));
    let hit = &results["hits"][0];
    reject_missing::<SearchHit>(hit, &required_fields(schema("SearchHit"), 6));
    reject_missing::<Ref>(&hit["project"], &required_fields(schema("Ref"), 6));

    round_trip::<SearchResponse>(json!({"hits": []}));
    round_trip::<SearchHit>(json!({"type": "service", "name": "Compute", "link": "/orbs"}));
    round_trip::<SearchHit>(json!({
        "type": "service", "name": "Compute", "link": "/orbs",
        "id": null, "project": null, "subtitle": null
    }));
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

fn response_schema() -> &'static str {
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let responses = block(block(path, 4, "get"), 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    block(block(content, 12, JSON), 14, "schema")
}

#[test]
fn openapi_declares_search_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: search\n"));
    assert!(get.contains("      x-min-role: self\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(optional_block(path, 4, "parameters").is_none());
    assert!(optional_block(get, 6, "requestBody").is_none());

    assert_eq!(
        block(get, 6, "parameters"),
        concat!(
            "      - name: q\n",
            "        in: query\n",
            "        required: true\n",
            "        schema:\n",
            "          type: string\n",
            "          minLength: 1\n",
            "          maxLength: 128\n",
            "      - $ref: '#/components/parameters/ProjectQuery'\n",
            "      - name: limit\n",
            "        in: query\n",
            "        schema:\n",
            "          type: integer\n",
            "          minimum: 1\n",
            "          maximum: 50\n",
            "          default: 20\n"
        )
    );
    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let project_query = block(components, 4, "ProjectQuery");
    assert!(project_query.starts_with("      name: project\n      in: query\n"));
    assert!(!project_query.contains("      required: true\n"));
    let project_schema = block(project_query, 6, "schema");
    assert!(project_schema.starts_with("        type: string\n        format: uuid\n"));

    let responses = block(get, 6, "responses");
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));
    let response = response_schema();
    assert!(response.starts_with("                type: object\n"));
    let hits = block(block(response, 16, "properties"), 18, "hits");
    assert!(hits.starts_with("                    type: array\n"));
    assert_eq!(
        block(hits, 20, "items"),
        "                      $ref: '#/components/schemas/SearchHit'\n"
    );
    assert_eq!(required_fields(response, 16), ["hits"]);
    assert_eq!(
        required_fields(schema("SearchHit"), 6),
        ["type", "name", "link"]
    );
    assert_eq!(required_fields(schema("Ref"), 6), ["id", "name"]);
}
