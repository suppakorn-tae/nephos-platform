//! Verify getIncident request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/incidents/{incident}";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const INCIDENT: &str = "0195fa62-4820-7000-8000-000000000002";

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

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, Serialize)]
struct GetIncidentPath {
    project: Uuid,
    incident: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct IncidentDetail {
    id: Uuid,
    kind: String,
    severity: Severity,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    policy: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    project_id: Option<Option<Uuid>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resource: Option<Option<IncidentResource>>,
    message: String,
    status: IncidentStatus,
    raised_at: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    acknowledged_by: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    acknowledged_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    resolved_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    peak: Option<Option<f64>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    timeline: Option<Vec<IncidentEvent>>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Severity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum IncidentStatus {
    Open,
    Acknowledged,
    Resolved,
}

#[derive(Debug, Deserialize, Serialize)]
struct Ref {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct IncidentResource {
    #[serde(
        rename = "type",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    kind: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    id: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct IncidentEvent {
    at: String,
    event: String,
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
    let path: GetIncidentPath = round_trip(json!({"project": PROJECT, "incident": INCIDENT}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{incident}", &path.incident.0);
    let request = Request::get(format!("/api/v1{route}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/incidents/{INCIDENT}")
    );
    assert!(request.uri().query().is_none());
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "incident": INCIDENT});
    reject_missing::<GetIncidentPath>(&path, &["project", "incident"]);
    for field in ["project", "incident"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<GetIncidentPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn success_response_matches_contract() {
    let incident = json!({
        "id": INCIDENT,
        "project_id": PROJECT,
        "kind": "policy",
        "severity": "warning",
        "policy": {
            "id": "0195fa62-4820-7000-8000-000000000003",
            "name": "High Orb CPU utilization"
        },
        "resource": {
            "type": "orb",
            "id": "0195fa62-4820-7000-8000-000000000004",
            "name": "fixture-orb"
        },
        "message": "Orb CPU utilization exceeded 80%",
        "status": "open",
        "raised_at": "2026-01-02T03:04:05Z",
        "acknowledged_by": null,
        "acknowledged_at": null,
        "resolved_at": null,
        "peak": 92.5,
        "timeline": [{
            "at": "2026-01-02T03:04:05Z",
            "event": "Opened: Orb CPU utilization exceeded 80%"
        }]
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<IncidentDetail>(incident.clone())).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        incident
    );
    reject_missing::<IncidentDetail>(&incident, &required_fields(schema("Incident"), 6));
    reject_missing::<IncidentEvent>(
        &incident["timeline"][0],
        &required_fields(schema("IncidentEvent"), 6),
    );
    reject_missing::<Ref>(&incident["policy"], &required_fields(schema("Ref"), 6));

    round_trip::<IncidentDetail>(json!({
        "id": INCIDENT,
        "kind": "policy",
        "severity": "warning",
        "message": "Orb CPU utilization exceeded 80%",
        "status": "open",
        "raised_at": "2026-01-02T03:04:05Z"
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

#[test]
fn openapi_declares_get_incident_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: getIncident\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));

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
            "- $ref: '#/components/parameters/IncidentId'",
        ]
    );
    for (component, name) in [("ProjectId", "project"), ("IncidentId", "incident")] {
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: path\n      required: true\n"
        )));
        let parameter_schema = block(parameter, 6, "schema");
        assert!(parameter_schema.starts_with("        type: string\n        format: uuid\n"));
    }
    assert!(optional_block(get, 6, "requestBody").is_none());

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    let response_schema = block(block(content, 12, JSON), 14, "schema");
    let all_of = block(response_schema, 16, "allOf");
    assert!(all_of.starts_with(
        "                - $ref: '#/components/schemas/Incident'\n                - type: object\n"
    ));
    let timeline = block(block(all_of, 18, "properties"), 20, "timeline");
    assert!(timeline.starts_with("                      type: array\n"));
    assert_eq!(
        block(timeline, 22, "items").trim(),
        "$ref: '#/components/schemas/IncidentEvent'"
    );
    assert!(optional_block(all_of, 18, "required").is_none());
}
