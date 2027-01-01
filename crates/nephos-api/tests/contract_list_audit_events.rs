//! Verify listAuditEvents request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/audit-events";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ACCOUNT: &str = "0195fa62-4820-7000-8000-000000000002";
const TOKEN: &str = "0195fa62-4820-7000-8000-000000000003";
const RESOURCE: &str = "0195fa62-4820-7000-8000-000000000004";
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
struct ListAuditEventsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct ListAuditEventsQuery {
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
    actor: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    action: Option<AuditAction>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resource_type: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resource_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "query_text",
        skip_serializing_if = "Option::is_none"
    )]
    q: Option<String>,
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

#[derive(Debug, Deserialize, Serialize)]
struct AuditEventList {
    items: Vec<AuditEvent>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct AuditEvent {
    id: i64,
    at: String,
    actor: Actor,
    #[serde(skip_serializing_if = "Option::is_none")]
    via_token: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<Uuid>,
    action: AuditAction,
    resource_type: String,
    resource_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource_name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    detail: Option<serde_json::Map<String, Value>>,
    summary: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum AuditAction {
    Create,
    Update,
    Delete,
}

#[derive(Debug, Deserialize, Serialize)]
struct Actor {
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<Uuid>,
    name: String,
    kind: ActorKind,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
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
    let path: ListAuditEventsPath = round_trip(json!({"project": PROJECT}));
    let route = PATH.replace("{project}", &path.project.0);
    let query: ListAuditEventsQuery = round_trip(json!({
        "page_size": 1,
        "page_token": "fixture-page-2",
        "order_by": "at desc",
        "since": SINCE,
        "until": UNTIL,
        "actor": ACCOUNT,
        "action": "update",
        "resource_type": "orb",
        "resource_id": RESOURCE,
        "q": "fixture-orb"
    }));
    let action = serde_json::to_value(query.action.unwrap()).unwrap();
    let wire_query = format!(
        "page_size={}&page_token={}&order_by={}&since={}&until={}&actor={}&action={}&resource_type={}&resource_id={}&q={}",
        query.page_size.unwrap(),
        query.page_token.unwrap(),
        query.order_by.unwrap().replace(' ', "%20"),
        query.since.unwrap(),
        query.until.unwrap(),
        query.actor.unwrap().0,
        action.as_str().unwrap(),
        query.resource_type.unwrap(),
        query.resource_id.unwrap(),
        query.q.unwrap()
    );
    let request = Request::get(format!("/api/v1{route}?{wire_query}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/audit-events")
    );
    assert_eq!(
        request.uri().query().unwrap(),
        format!(
            "page_size=1&page_token=fixture-page-2&order_by=at%20desc&since={SINCE}&until={UNTIL}&actor={ACCOUNT}&action=update&resource_type=orb&resource_id={RESOURCE}&q=fixture-orb"
        )
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());

    round_trip::<ListAuditEventsQuery>(json!({}));
    round_trip::<ListAuditEventsQuery>(json!({"page_size": 500}));
}

#[test]
fn invalid_requests_are_rejected() {
    let path = json!({"project": PROJECT});
    reject_missing::<ListAuditEventsPath>(&path, &["project"]);
    for value in [json!("bad-uuid"), json!(42), Value::Null] {
        assert!(
            serde_json::from_value::<ListAuditEventsPath>(json!({"project": value})).is_err(),
            "invalid project {value}"
        );
    }

    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "1"}),
        json!({"page_token": null}),
        json!({"order_by": "at sideways"}),
        json!({"since": 42}),
        json!({"until": null}),
        json!({"actor": "bad-uuid"}),
        json!({"action": "read"}),
        json!({"resource_type": 42}),
        json!({"resource_id": null}),
        json!({"q": "x".repeat(129)}),
    ] {
        assert!(
            serde_json::from_value::<ListAuditEventsQuery>(invalid.clone()).is_err(),
            "accepted invalid query {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let page = json!({
        "items": [{
            "id": 42,
            "at": "2026-01-02T03:04:05Z",
            "actor": {"id": ACCOUNT, "name": "fixture-operator", "kind": "account"},
            "via_token": {"id": TOKEN, "name": "fixture-automation"},
            "project_id": PROJECT,
            "action": "update",
            "resource_type": "orb",
            "resource_id": RESOURCE,
            "resource_name": "fixture-orb",
            "detail": {"previous_name": "previous-orb"},
            "summary": "Renamed orb to fixture-orb"
        }],
        "total_size": 3,
        "next_page_token": "fixture-page-3"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<AuditEventList>(page.clone())).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        page
    );

    let list = block(schema("AuditEventList"), 6, "allOf");
    reject_missing::<AuditEventList>(&page, &required_fields(list, 8));
    reject_missing::<AuditEventList>(&page, &required_fields(schema("Page"), 6));
    let event = &page["items"][0];
    reject_missing::<AuditEvent>(event, &required_fields(schema("AuditEvent"), 6));
    reject_missing::<Actor>(&event["actor"], &required_fields(schema("Actor"), 6));
    reject_missing::<Ref>(&event["via_token"], &required_fields(schema("Ref"), 6));

    round_trip::<AuditEventList>(json!({"items": [], "total_size": 0}));
    let last_page: AuditEventList =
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
fn openapi_declares_list_audit_events_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: listAuditEvents\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(optional_block(get, 6, "requestBody").is_none());

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let parameters: Vec<_> = [(path, 4, "\n    - "), (get, 6, "\n      - ")]
        .into_iter()
        .flat_map(|(source, indent, separator)| {
            optional_block(source, indent, "parameters")
                .and_then(|body| body.strip_prefix(&separator[1..]))
                .into_iter()
                .flat_map(move |body| body.split(separator).map(str::trim_end))
        })
        .collect();
    assert_eq!(parameters.len(), 11);
    assert!(parameters.contains(&"$ref: '#/components/parameters/ProjectId'"));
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
        ("Since", "since", &["type: string", "format: date-time"]),
        ("Until", "until", &["type: string", "format: date-time"]),
        ("Q", "q", &["type: string", "maxLength: 128"]),
    ] {
        let reference = format!("$ref: '#/components/parameters/{component}'");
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

    for (name, schema_lines) in [
        ("actor", &["type: string", "format: uuid"][..]),
        (
            "action",
            &["type: string", "enum:", "- create", "- update", "- delete"],
        ),
        ("resource_type", &["type: string"]),
        ("resource_id", &["type: string"]),
    ] {
        let prefix = format!("name: {name}\n        in: query\n");
        let parameter = parameters
            .iter()
            .find(|entry| entry.starts_with(&prefix))
            .unwrap_or_else(|| panic!("missing {name}"));
        assert!(!parameter.contains("        required: true\n"));
        let parameter_schema = block(parameter, 8, "schema");
        assert!(
            parameter_schema
                .lines()
                .map(str::trim_start)
                .take(schema_lines.len())
                .eq(schema_lines.iter().copied()),
            "unexpected {name} schema"
        );
    }

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    assert_eq!(
        response_schema,
        "                $ref: '#/components/schemas/AuditEventList'\n"
    );
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let list = block(schema("AuditEventList"), 6, "allOf");
    assert!(list.contains("      - $ref: '#/components/schemas/Page'\n"));
    let items = block(block(list, 8, "properties"), 10, "items");
    assert!(items.starts_with("            type: array\n"));
    assert_eq!(
        block(items, 12, "items"),
        "              $ref: '#/components/schemas/AuditEvent'\n"
    );
    assert_eq!(required_fields(list, 8), ["items"]);
    assert_eq!(required_fields(schema("Page"), 6), ["total_size"]);
    let event = schema("AuditEvent");
    assert_eq!(
        required_fields(event, 6),
        [
            "id",
            "at",
            "actor",
            "action",
            "resource_type",
            "resource_id",
            "summary"
        ]
    );
    let properties = block(event, 6, "properties");
    assert_eq!(
        block(properties, 8, "actor").trim(),
        "$ref: '#/components/schemas/Actor'"
    );
    assert_eq!(
        block(block(properties, 8, "action"), 10, "enum"),
        "          - create\n          - update\n          - delete\n"
    );
    let actor = schema("Actor");
    assert_eq!(required_fields(actor, 6), ["name", "kind"]);
    let kind = block(block(actor, 6, "properties"), 8, "kind");
    assert_eq!(
        block(kind, 10, "enum"),
        "          - account\n          - iam\n          - nephos\n          - strata\n          - stratactl\n"
    );
}
