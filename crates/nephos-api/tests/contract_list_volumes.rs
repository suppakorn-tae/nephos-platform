//! Verify listVolumes request and response fixtures against the API contract.

use axum::{
    body::{Body, to_bytes},
    http::{Method, Request, Response, StatusCode, header::CONTENT_TYPE},
};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes";
const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const NODE: &str = "00000000-0000-7000-8000-000000000002";
const WORKLOAD: &str = "00000000-0000-7000-8000-000000000003";
const VOLUME: &str = "00000000-0000-7000-8000-000000000004";
const POOL: &str = "00000000-0000-7000-8000-000000000005";
const REQUIRED_VOLUME_FIELDS: [&str; 10] = [
    "id",
    "project_id",
    "name",
    "kind",
    "state",
    "attachment",
    "size_gib",
    "node",
    "pool",
    "created_at",
];

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "String")]
struct Uuid(String);

impl TryFrom<String> for Uuid {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        let groups = value.split('-');
        if groups.clone().count() != 5
            || !groups.zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err("expected a UUID string");
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListVolumesPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListVolumesQuery {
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
        deserialize_with = "query_text",
        skip_serializing_if = "Option::is_none"
    )]
    q: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    node: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    attachment: Option<Attachment>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    workload: Option<Uuid>,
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

fn query_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 128 {
        return Err(D::Error::custom("q exceeds 128 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Attachment {
    InUse,
    Detached,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeState {
    Creating,
    Ready,
    Lost,
    Deleting,
    Unknown,
}

#[derive(Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Deserialize, Serialize)]
struct Volume {
    id: Uuid,
    project_id: Uuid,
    name: String,
    kind: VolumeKind,
    state: VolumeState,
    attachment: Attachment,
    size_gib: i64,
    node: ResourceRef,
    pool: ResourceRef,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    attached_to: Option<ResourceRef>,
}

#[derive(Deserialize, Serialize)]
struct VolumeList {
    items: Vec<Volume>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[tokio::test]
async fn request_matches_contract() {
    let path = ListVolumesPath {
        project: Uuid(PROJECT.into()),
    };
    let path_params = serde_json::to_value(&path).unwrap();
    assert_eq!(path_params, json!({"project": PROJECT}));
    assert_eq!(
        serde_json::from_value::<ListVolumesPath>(path_params).unwrap(),
        path
    );

    let query = ListVolumesQuery {
        page_size: Some(1),
        page_token: Some("synthetic-page-2".into()),
        order_by: Some("name asc".into()),
        q: Some("data".into()),
        node: Some(Uuid(NODE.into())),
        attachment: Some(Attachment::InUse),
        workload: Some(Uuid(WORKLOAD.into())),
    };
    let query_params = serde_json::to_value(&query).unwrap();
    assert_eq!(
        query_params,
        json!({
            "page_size": 1, "page_token": "synthetic-page-2", "order_by": "name asc", "q": "data",
            "node": NODE, "attachment": "in_use", "workload": WORKLOAD
        })
    );
    assert_eq!(
        serde_json::from_value::<ListVolumesQuery>(query_params).unwrap(),
        query
    );

    let route = PATH.replace("{project}", &path.project.0);
    let wire_query = format!(
        "page_size=1&page_token=synthetic-page-2&order_by=name%20asc&q=data&node={NODE}&attachment=in_use&workload={WORKLOAD}"
    );
    let request = Request::get(format!("/api/v1{route}?{wire_query}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/volumes")
    );
    assert_eq!(request.uri().query(), Some(wire_query.as_str()));
    assert!(to_bytes(request.into_body(), 0).await.unwrap().is_empty());

    let empty = serde_json::from_value::<ListVolumesQuery>(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    for invalid in [
        json!({}),
        json!({"project": "not-a-uuid"}),
        json!({"project": 42}),
        json!({"project": null}),
    ] {
        assert!(serde_json::from_value::<ListVolumesPath>(invalid).is_err());
    }
}

#[test]
fn invalid_query_parameters_are_rejected() {
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_token": null}),
        json!({"order_by": "name sideways"}),
        json!({"q": "x".repeat(129)}),
        json!({"node": "not-a-uuid"}),
        json!({"attachment": "attached"}),
        json!({"workload": "not-a-uuid"}),
    ] {
        assert!(
            serde_json::from_value::<ListVolumesQuery>(invalid.clone()).is_err(),
            "accepted invalid query parameters {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = json!({
        "items": [{
            "id": VOLUME, "project_id": PROJECT, "name": "synthetic-data",
            "kind": "data", "state": "ready", "attachment": "in_use", "size_gib": 40,
            "node": {"id": NODE, "name": "synthetic-node"},
            "pool": {"id": POOL, "name": "synthetic-pool"},
            "attached_to": {"id": WORKLOAD, "name": "synthetic-workload"},
            "created_at": "2026-12-19T08:22:00Z"
        }],
        "total_size": 3,
        "next_page_token": "synthetic-page-3"
    });
    let page: VolumeList = serde_json::from_value(fixture.clone()).unwrap();
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "application/json")
        .body(serde_json::to_vec(&page).unwrap())
        .unwrap();
    assert_eq!(response.status().as_u16(), 200);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        fixture
    );

    for last_page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let page: VolumeList = serde_json::from_value(last_page).unwrap();
        assert!(page.items.is_empty());
        assert!(page.next_page_token.is_none());
    }

    for field in ["items", "total_size"] {
        let mut missing = fixture.clone();
        missing.as_object_mut().unwrap().remove(field).unwrap();
        assert!(
            serde_json::from_value::<VolumeList>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in REQUIRED_VOLUME_FIELDS {
        let mut missing = fixture.clone();
        missing["items"][0]
            .as_object_mut()
            .unwrap()
            .remove(field)
            .unwrap();
        assert!(
            serde_json::from_value::<VolumeList>(missing).is_err(),
            "missing items[0].{field}"
        );
    }
}

// The generated YAML uses two-space indentation and indentless sequences.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> Option<&'a str> {
    let marker = format!("{:indent$}{key}:\n", "");
    let content = source.strip_prefix(&marker).or_else(|| {
        source
            .split_once(&format!("\n{marker}"))
            .map(|(_, body)| body)
    })?;
    let child_prefix = " ".repeat(indent + 2);
    let sequence_prefix = format!("{:indent$}- ", "");
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&child_prefix) || line.starts_with(&sequence_prefix))
        .map(str::len)
        .sum();
    Some(&content[..len])
}

#[test]
fn openapi_declares_list_volumes_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths").unwrap(), 2, PATH).unwrap();
    let get = block(path, 4, "get").unwrap();
    assert!(get.contains("      operationId: listVolumes\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(!get.contains("\n      requestBody:"));

    let components = block(CONTRACT, 0, "components").unwrap();
    let definitions = block(components, 2, "parameters").unwrap();
    let parameters: Vec<_> = [
        (block(path, 4, "parameters").unwrap_or_default(), "    - "),
        (block(get, 6, "parameters").unwrap(), "      - "),
    ]
    .into_iter()
    .flat_map(|(level, prefix)| {
        level
            .lines()
            .filter_map(move |line| line.strip_prefix(prefix))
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
        ("Q", "q", "query", &["type: string", "maxLength: 128"]),
        (
            "NodeFilter",
            "node",
            "query",
            &["type: string", "format: uuid"],
        ),
    ] {
        let reference = format!("$ref: '#/components/parameters/{component}'");
        assert!(parameters.contains(&reference.as_str()), "missing {name}");
        let parameter = block(definitions, 4, component).unwrap();
        assert!(parameter.contains(&format!("      name: {name}\n")));
        assert!(parameter.contains(&format!("      in: {location}\n")));
        assert_eq!(
            parameter.contains("      required: true\n"),
            location == "path"
        );
        let schema = block(parameter, 6, "schema").unwrap();
        for line in schema_lines {
            assert!(
                schema.contains(&format!("        {line}\n")),
                "missing {name} schema entry {line}"
            );
        }
    }
    let query = block(get, 6, "parameters").unwrap();
    assert!(query.contains(concat!(
        "      - name: attachment\n        in: query\n        schema:\n",
        "          type: string\n          enum:\n          - in_use\n          - detached\n"
    )));
    assert!(query.contains(concat!(
        "      - name: workload\n        in: query\n        schema:\n",
        "          type: string\n          format: uuid\n"
    )));

    let responses = block(get, 6, "responses").unwrap();
    let ok = block(responses, 8, "'200'").unwrap();
    let content = block(ok, 10, "content").unwrap();
    let json = block(content, 12, "application/json").unwrap();
    let schema = block(json, 14, "schema").unwrap();
    assert!(schema.contains("                $ref: '#/components/schemas/VolumeList'\n"));

    let schemas = block(components, 2, "schemas").unwrap();
    let list = block(schemas, 4, "VolumeList").unwrap();
    assert!(list.contains("      - $ref: '#/components/schemas/Page'\n"));
    assert!(list.contains(concat!(
        "          items:\n            type: array\n            items:\n",
        "              $ref: '#/components/schemas/Volume'\n",
        "        required:\n        - items\n"
    )));
    let page = block(schemas, 4, "Page").unwrap();
    assert_eq!(block(page, 6, "required"), Some("      - total_size\n"));
    let volume = block(schemas, 4, "Volume").unwrap();
    let required: Vec<_> = block(volume, 6, "required")
        .unwrap()
        .lines()
        .map(|line| line.strip_prefix("      - ").unwrap())
        .collect();
    assert_eq!(required.len(), REQUIRED_VOLUME_FIELDS.len());
    for field in REQUIRED_VOLUME_FIELDS {
        assert!(required.contains(&field), "missing required field {field}");
    }
}
