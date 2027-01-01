//! Verify deleteDashboard request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/dashboards/{dashboard}";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const DASHBOARD: &str = "0195fa62-4820-7000-8000-000000000002";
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

#[derive(Debug, Deserialize, Serialize)]
struct DeleteDashboardPath {
    project: Uuid,
    dashboard: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct DeleteDashboardHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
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
    let path: DeleteDashboardPath = round_trip(json!({"project": PROJECT, "dashboard": DASHBOARD}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{dashboard}", &path.dashboard.0);

    for (wire, expected) in [(json!({"If-Match": ETAG}), Some(ETAG)), (json!({}), None)] {
        let headers: DeleteDashboardHeaders = round_trip(wire);
        let mut request = Request::delete(format!("/api/v1{route}"));
        if let Some(if_match) = headers.if_match {
            request = request.header(header::IF_MATCH, if_match);
        }
        let request = request.body(Vec::<u8>::new()).unwrap();

        assert_eq!(request.method(), Method::DELETE);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT}/dashboards/{DASHBOARD}")
        );
        assert!(request.uri().query().is_none());
        assert_eq!(
            request
                .headers()
                .get(header::IF_MATCH)
                .map(|value| value.to_str().unwrap()),
            expected
        );
        assert!(!request.headers().contains_key(header::CONTENT_TYPE));
        assert!(request.body().is_empty());
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "dashboard": DASHBOARD});
    reject_missing::<DeleteDashboardPath>(&path, &["project", "dashboard"]);
    for field in ["project", "dashboard"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<DeleteDashboardPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    for value in [json!(42), Value::Null] {
        let invalid = json!({"If-Match": value});
        assert!(
            serde_json::from_value::<DeleteDashboardHeaders>(invalid.clone()).is_err(),
            "invalid headers {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let response = Response::builder()
        .status(StatusCode::NO_CONTENT)
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert!(!response.headers().contains_key(header::CONTENT_TYPE));
    assert!(response.body().is_empty());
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

#[test]
fn openapi_declares_delete_dashboard_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let delete = block(path, 4, "delete");
    assert!(delete.starts_with("      operationId: deleteDashboard\n"));
    assert!(delete.contains("      x-min-role: member\n"));
    assert!(delete.contains("      x-write: true\n"));

    let components = block(CONTRACT, 0, "components");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let delete_parameters = block(delete, 6, "parameters");
    // Path-item parameters apply to DELETE along with its own parameters.
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(delete_parameters.lines())
        .map(str::trim_start)
        .collect();
    assert_eq!(
        parameters,
        [
            "- $ref: '#/components/parameters/ProjectId'",
            "- $ref: '#/components/parameters/DashboardId'",
            "- $ref: '#/components/parameters/IfMatch'",
        ]
    );

    let parameters = block(components, 2, "parameters");
    for (component, name) in [("ProjectId", "project"), ("DashboardId", "dashboard")] {
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: path\n")));
        assert!(parameter.contains("      required: true\n"));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        assert!(schema.contains("        format: uuid\n"));
    }

    let if_match = block(parameters, 4, "IfMatch");
    assert!(if_match.starts_with("      name: If-Match\n      in: header\n"));
    assert!(!if_match.contains("      required: true\n"));
    assert!(block(if_match, 6, "schema").contains("        type: string\n"));
    assert!(optional_block(delete, 6, "requestBody").is_none());

    let responses = block(delete, 6, "responses");
    let no_content = block(
        responses,
        8,
        &format!("'{}'", StatusCode::NO_CONTENT.as_u16()),
    );
    assert!(no_content.contains("$ref: '#/components/responses/NoContent'"));
    let no_content = block(block(components, 2, "responses"), 4, "NoContent");
    assert!(optional_block(no_content, 6, "content").is_none());
}
