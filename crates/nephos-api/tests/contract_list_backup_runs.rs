//! Verify listBackupRuns request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/admin/backup-runs";
const JSON: &str = "application/json";
const RUN: &str = "0195fa62-4820-7000-8000-000000000001";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000002";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000003";
const SINCE: &str = "2026-01-02T00:00:00Z";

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
struct ListBackupRunsQuery {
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
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    since: Option<String>,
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
struct BackupRunList {
    items: Vec<BackupRun>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct BackupRun {
    id: Uuid,
    kind: BackupRunKind,
    what: String,
    state: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    destination_id: Option<Option<Uuid>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    revision: Option<NonZeroU64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    verified_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    project: Option<Option<ResourceRef>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    started_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    finished_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    size_bytes: Option<Option<i64>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    error: Option<Option<String>>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum BackupRunKind {
    Workload,
    DbCopy,
    System,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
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
    let query: ListBackupRunsQuery = round_trip(json!({
        "page_size": 1,
        "page_token": "fixture-page-2",
        "order_by": "started_at desc",
        "since": SINCE
    }));
    let wire_query = format!(
        "page_size={}&page_token={}&order_by={}&since={}",
        query.page_size.unwrap(),
        query.page_token.unwrap(),
        query.order_by.unwrap().replace(' ', "%20"),
        query.since.unwrap()
    );
    let request = Request::get(format!("/api/v1{PATH}?{wire_query}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(request.uri().path(), "/api/v1/admin/backup-runs");
    assert_eq!(
        request.uri().query().unwrap(),
        format!("page_size=1&page_token=fixture-page-2&order_by=started_at%20desc&since={SINCE}")
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());

    round_trip::<ListBackupRunsQuery>(json!({}));
    round_trip::<ListBackupRunsQuery>(json!({"page_size": 500}));
}

#[test]
fn invalid_requests_are_rejected() {
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "1"}),
        json!({"page_token": null}),
        json!({"order_by": "started_at sideways"}),
        json!({"since": 42}),
    ] {
        assert!(
            serde_json::from_value::<ListBackupRunsQuery>(invalid.clone()).is_err(),
            "accepted invalid query {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let page = json!({
        "items": [{
            "id": RUN,
            "kind": "workload",
            "what": "fixture-workload",
            "state": "succeeded",
            "destination_id": DESTINATION,
            "revision": 1,
            "verified_at": "2026-01-02T03:05:06Z",
            "project": {"id": PROJECT, "name": "fixture-project"},
            "started_at": "2026-01-02T03:04:05Z",
            "finished_at": "2026-01-02T03:05:05Z",
            "size_bytes": 4096,
            "error": null
        }],
        "total_size": 3,
        "next_page_token": "fixture-page-3"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<BackupRunList>(page.clone())).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        page
    );

    let list = block(schema("BackupRunList"), 6, "allOf");
    reject_missing::<BackupRunList>(&page, &required_fields(list, 8));
    reject_missing::<BackupRunList>(&page, &required_fields(schema("Page"), 6));
    let run = &page["items"][0];
    reject_missing::<BackupRun>(run, &required_fields(schema("BackupRun"), 6));
    reject_missing::<ResourceRef>(&run["project"], &required_fields(schema("Ref"), 6));

    round_trip::<BackupRun>(json!({
        "id": RUN,
        "kind": "db_copy",
        "what": "fixture-db-copy",
        "state": "queued",
        "destination_id": null,
        "project": null
    }));
    round_trip::<BackupRunList>(json!({"items": [], "total_size": 0}));
    let last_page: BackupRunList =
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
fn openapi_declares_list_backup_runs_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: listBackupRuns\n"));
    assert!(get.contains("      x-min-role: admin\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(optional_block(path, 4, "parameters").is_none());
    assert!(optional_block(get, 6, "requestBody").is_none());

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let parameters: Vec<_> = block(get, 6, "parameters").lines().collect();
    assert_eq!(parameters.len(), 4);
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
        ("Since", "since", &["type: string", "format: date-time"]),
    ] {
        let reference = format!("      - $ref: '#/components/parameters/{component}'");
        assert!(parameters.contains(&reference.as_str()), "missing {name}");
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
        "                $ref: '#/components/schemas/BackupRunList'\n"
    );
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let list = block(schema("BackupRunList"), 6, "allOf");
    assert!(list.contains("      - $ref: '#/components/schemas/Page'\n"));
    let items = block(block(list, 8, "properties"), 10, "items");
    assert!(items.starts_with("            type: array\n"));
    assert_eq!(
        block(items, 12, "items"),
        "              $ref: '#/components/schemas/BackupRun'\n"
    );
    assert_eq!(required_fields(list, 8), ["items"]);
    assert_eq!(required_fields(schema("Page"), 6), ["total_size"]);
    let run = schema("BackupRun");
    assert_eq!(required_fields(run, 6), ["id", "kind", "what", "state"]);
    let properties = block(run, 6, "properties");
    assert_eq!(
        block(block(properties, 8, "kind"), 10, "enum"),
        "          - workload\n          - db_copy\n          - system\n"
    );
    assert_eq!(required_fields(schema("Ref"), 6), ["id", "name"]);
}
