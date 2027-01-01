//! Verify acknowledgeIncident request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/incidents/{incident}/acknowledge";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const INCIDENT: &str = "0195fa62-4820-7000-8000-000000000002";
const ACCOUNT: &str = "0195fa62-4820-7000-8000-000000000003";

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
struct AcknowledgeIncidentPath {
    project: Uuid,
    incident: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct Incident {
    id: Uuid,
    kind: String,
    severity: IncidentSeverity,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource: Option<IncidentResource>,
    message: String,
    status: IncidentStatus,
    raised_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    acknowledged_by: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    acknowledged_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resolved_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    peak: Option<f64>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum IncidentSeverity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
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
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    resource_type: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    id: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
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

#[test]
fn request_matches_contract() {
    let path: AcknowledgeIncidentPath =
        round_trip(json!({"project": PROJECT, "incident": INCIDENT}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{incident}", &path.incident.0);
    let request = Request::post(format!("/api/v1{route}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::POST);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/incidents/{INCIDENT}/acknowledge")
    );
    assert!(request.uri().query().is_none());
    assert!(request.headers().is_empty());
    assert!(request.body().is_empty());
}

#[test]
fn invalid_request_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "incident": INCIDENT});
    reject_missing::<AcknowledgeIncidentPath>(&path, &["project", "incident"]);
    for field in ["project", "incident"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<AcknowledgeIncidentPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn success_response_matches_contract() {
    let incident = json!({
        "id": INCIDENT,
        "kind": "workload_crashed",
        "severity": "warning",
        "project_id": PROJECT,
        "message": "Fixture workload crashed",
        "status": "acknowledged",
        "raised_at": "2026-01-02T03:04:05Z",
        "acknowledged_by": {"id": ACCOUNT, "name": "fixture-member"},
        "acknowledged_at": "2026-01-02T03:05:00Z"
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<Incident>(incident.clone())).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        incident
    );
    reject_missing::<Incident>(&incident, &required_fields(schema("Incident"), 6));
    reject_missing::<Ref>(
        &incident["acknowledged_by"],
        &required_fields(schema("Ref"), 6),
    );

    round_trip::<Incident>(json!({
        "id": INCIDENT,
        "kind": "workload_crashed",
        "severity": "warning",
        "message": "Fixture workload crashed",
        "status": "acknowledged",
        "raised_at": "2026-01-02T03:04:05Z"
    }));

    let mut invalid = incident;
    invalid["status"] = json!("pending");
    assert!(serde_json::from_value::<Incident>(invalid).is_err());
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
fn openapi_declares_acknowledge_incident_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: acknowledgeIncident\n"));
    assert!(post.contains("      x-min-role: member\n"));
    assert!(post.contains("      x-write: true\n"));
    assert!(optional_block(post, 6, "requestBody").is_none());

    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let post_parameters = optional_block(post, 6, "parameters").unwrap_or_default();
    // Path-item parameters apply to POST along with its own parameters.
    let parameter_refs: Vec<_> = path_parameters
        .lines()
        .chain(post_parameters.lines())
        .map(str::trim_start)
        .collect();
    assert_eq!(
        parameter_refs,
        [
            "- $ref: '#/components/parameters/ProjectId'",
            "- $ref: '#/components/parameters/IncidentId'",
        ]
    );

    let parameters = block(block(CONTRACT, 0, "components"), 2, "parameters");
    for (component, name) in [("ProjectId", "project"), ("IncidentId", "incident")] {
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: path\n")));
        assert!(parameter.contains("      required: true\n"));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n        format: uuid\n"));
    }

    let responses = block(post, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    assert_eq!(
        block(block(content, 12, JSON), 14, "schema").trim(),
        "$ref: '#/components/schemas/Incident'"
    );
}
