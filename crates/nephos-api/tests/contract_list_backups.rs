//! Verify listBackups request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/backups";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const WORKLOAD: &str = "0195fa62-4820-7000-8000-000000000002";
const BACKUP: &str = "0195fa62-4820-7000-8000-000000000003";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000004";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000005";
const SINCE: &str = "2026-01-02T00:00:00Z";
const UNTIL: &str = "2026-01-03T00:00:00Z";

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
struct ListBackupsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct ListBackupsQuery {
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
    workload: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    since: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    until: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    state: Option<BackupState>,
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
struct BackupList {
    items: Vec<Backup>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Backup {
    id: Uuid,
    project_id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    destination_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    workload: Option<ResourceRef>,
    state: BackupState,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    files: Vec<BackupFile>,
    manifest_verified: bool,
    size_bytes: i64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum BackupState {
    Queued,
    Running,
    Succeeded,
    Failed,
}

#[derive(Debug, Deserialize, Serialize)]
struct BackupFile {
    #[serde(skip_serializing_if = "Option::is_none")]
    volume: Option<ResourceRef>,
    size_bytes: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_volume_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kind: Option<BackupDiskKind>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_size_bytes: Option<i64>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum BackupDiskKind {
    Root,
    Data,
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
    let path: ListBackupsPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let query: ListBackupsQuery = round_trip(json!({
        "page_size": 1,
        "page_token": "fixture-page-2",
        "order_by": "started_at desc",
        "workload": WORKLOAD,
        "since": SINCE,
        "until": UNTIL,
        "state": "succeeded"
    }));
    let state = serde_json::to_value(query.state.unwrap()).unwrap();
    let wire_query = format!(
        "page_size={}&page_token={}&order_by={}&workload={}&since={}&until={}&state={}",
        query.page_size.unwrap(),
        query.page_token.unwrap(),
        query.order_by.unwrap().replace(' ', "%20"),
        query.workload.unwrap().0,
        query.since.unwrap(),
        query.until.unwrap(),
        state.as_str().unwrap()
    );
    let request = Request::get(format!("/api/v1{route}?{wire_query}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/backups")
    );
    assert_eq!(
        request.uri().query().unwrap(),
        format!(
            "page_size=1&page_token=fixture-page-2&order_by=started_at%20desc&workload={WORKLOAD}&since={SINCE}&until={UNTIL}&state=succeeded"
        )
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());

    round_trip::<ListBackupsQuery>(json!({}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    reject_missing::<ListBackupsPath>(&json!({"project": PROJECT}), &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(serde_json::from_value::<ListBackupsPath>(json!({"project": value})).is_err());
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "1"}),
        json!({"page_token": null}),
        json!({"order_by": "created_at sideways"}),
        json!({"workload": "bad-uuid"}),
        json!({"since": 42}),
        json!({"until": null}),
        json!({"state": "ready"}),
    ] {
        assert!(
            serde_json::from_value::<ListBackupsQuery>(invalid.clone()).is_err(),
            "accepted invalid query {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let page = json!({
        "items": [{
            "id": BACKUP,
            "project_id": PROJECT,
            "destination_id": DESTINATION,
            "workload": {"id": WORKLOAD, "name": "fixture-workload"},
            "state": "succeeded",
            "started_at": "2026-01-02T03:04:05Z",
            "finished_at": "2026-01-02T03:05:05Z",
            "files": [{
                "size_bytes": 4096,
                "source_volume_id": VOLUME,
                "kind": "root",
                "source_size_bytes": 1073741824
            }],
            "manifest_verified": true,
            "size_bytes": 4096
        }],
        "total_size": 3,
        "next_page_token": "fixture-page-3"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<BackupList>(page.clone())).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        page
    );

    let list = block(schema("BackupList"), 6, "allOf");
    reject_missing::<BackupList>(&page, &required_fields(list, 8));
    reject_missing::<BackupList>(&page, &required_fields(schema("Page"), 6));
    reject_missing::<Backup>(&page["items"][0], &required_fields(schema("Backup"), 6));
    reject_missing::<BackupFile>(
        &page["items"][0]["files"][0],
        &required_fields(schema("BackupFile"), 6),
    );
    reject_missing::<ResourceRef>(
        &page["items"][0]["workload"],
        &required_fields(schema("Ref"), 6),
    );

    round_trip::<BackupList>(json!({"items": [], "total_size": 0}));
    let last_page: BackupList =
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
fn openapi_declares_list_backups_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: listBackups\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(optional_block(get, 6, "requestBody").is_none());

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    // Path-item parameters apply to GET along with its own parameters.
    let parameters: Vec<_> = [(path, 4, "\n    - "), (get, 6, "\n      - ")]
        .into_iter()
        .flat_map(|(source, indent, separator)| {
            optional_block(source, indent, "parameters")
                .and_then(|body| body.strip_prefix(&separator[1..]))
                .into_iter()
                .flat_map(move |body| body.split(separator).map(str::trim_end))
        })
        .collect();
    assert_eq!(parameters.len(), 8);
    for (component, name, location, schema_lines) in [
        (
            "ProjectId",
            "project",
            "path",
            &["type: string", "format: uuid"][..],
        ),
        (
            "PageSize",
            "page_size",
            "query",
            &["type: integer", "minimum: 1", "maximum: 500"],
        ),
        ("PageToken", "page_token", "query", &["type: string"]),
        (
            "OrderBy",
            "order_by",
            "query",
            &["type: string", "pattern: ^[a-z_]+( (asc|desc))?$"],
        ),
        (
            "Since",
            "since",
            "query",
            &["type: string", "format: date-time"],
        ),
        (
            "Until",
            "until",
            "query",
            &["type: string", "format: date-time"],
        ),
    ] {
        let reference = format!("$ref: '#/components/parameters/{component}'");
        assert!(parameters.contains(&reference.as_str()), "missing {name}");
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(
            parameter.contains("      required: true\n"),
            location == "path"
        );
        let parameter_schema = block(parameter, 6, "schema");
        for line in schema_lines {
            assert!(
                parameter_schema.contains(&format!("        {line}\n")),
                "missing {name} schema entry {line}"
            );
        }
    }
    let workload = parameters
        .iter()
        .find(|entry| entry.starts_with("name: workload\n        in: query\n"))
        .unwrap();
    assert!(!workload.contains("        required: true\n"));
    assert!(
        block(workload, 8, "schema")
            .starts_with("          type: string\n          format: uuid\n")
    );

    let state = parameters
        .iter()
        .find(|entry| entry.starts_with("name: state\n        in: query\n"))
        .unwrap();
    assert!(!state.contains("        required: true\n"));
    let state_schema = block(state, 8, "schema");
    assert!(state_schema.starts_with("          type: string\n"));
    let states =
        "          - queued\n          - running\n          - succeeded\n          - failed";
    assert_eq!(block(state_schema, 10, "enum").trim_end(), states);
    let backup_properties = block(schema("Backup"), 6, "properties");
    let backup_state = block(backup_properties, 8, "state");
    assert_eq!(block(backup_state, 10, "enum").trim_end(), states);

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    assert_eq!(
        response_schema,
        "                $ref: '#/components/schemas/BackupList'\n"
    );
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let list = block(schema("BackupList"), 6, "allOf");
    assert!(list.contains("      - $ref: '#/components/schemas/Page'\n"));
    let items = block(block(list, 8, "properties"), 10, "items");
    assert!(items.starts_with("            type: array\n"));
    assert_eq!(
        block(items, 12, "items"),
        "              $ref: '#/components/schemas/Backup'\n"
    );
    assert_eq!(required_fields(list, 8), ["items"]);
    assert_eq!(required_fields(schema("Page"), 6), ["total_size"]);
    assert_eq!(
        required_fields(schema("Backup"), 6),
        [
            "id",
            "project_id",
            "state",
            "files",
            "manifest_verified",
            "size_bytes"
        ]
    );
    let files = block(backup_properties, 8, "files");
    assert!(files.starts_with("          type: array\n"));
    assert_eq!(
        block(files, 10, "items"),
        "            $ref: '#/components/schemas/BackupFile'\n"
    );
    assert_eq!(required_fields(schema("BackupFile"), 6), ["size_bytes"]);
    assert_eq!(required_fields(schema("Ref"), 6), ["id", "name"]);
}
