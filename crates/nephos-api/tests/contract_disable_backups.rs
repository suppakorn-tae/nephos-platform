//! Verify disableBackups request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/backup-policy";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const ETAG: &str = "\"backup-policy-v1\"";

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
struct DisableBackupsPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct DisableBackupsHeaders {
    #[serde(rename = "If-Match", deserialize_with = "strong_etag")]
    if_match: String,
}

fn strong_etag<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let opaque_tag = value
        .strip_prefix('"')
        .and_then(|tag| tag.strip_suffix('"'));
    if opaque_tag.is_some_and(|tag| {
        !tag.is_empty() && tag.bytes().all(|byte| matches!(byte, b'!' | b'#'..=b'~'))
    }) {
        Ok(value)
    } else {
        Err(D::Error::custom("expected one strong ETag"))
    }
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
    let path: DisableBackupsPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let headers: DisableBackupsHeaders = round_trip(json!({"If-Match": ETAG}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    let request = Request::delete(format!("/api/v1{route}"))
        .header(header::IF_MATCH, &headers.if_match)
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::DELETE);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/backup-policy")
    );
    assert!(request.uri().query().is_none());
    assert_eq!(request.headers()[header::IF_MATCH], ETAG);
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    assert!(request.body().is_empty());
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<DisableBackupsPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<DisableBackupsPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<DisableBackupsHeaders>(&json!({"If-Match": ETAG}), &["If-Match"]);
    for tag in [
        Value::Null,
        json!(42),
        json!("*"),
        json!(r#"W/"backup-policy-v1""#),
        json!(r#""v1", "v2""#),
    ] {
        assert!(
            serde_json::from_value::<DisableBackupsHeaders>(json!({"If-Match": tag})).is_err(),
            "invalid If-Match {tag}"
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
fn openapi_declares_disable_backups_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let delete = block(path, 4, "delete");
    assert!(delete.starts_with("      operationId: disableBackups\n"));
    assert!(delete.contains("      x-min-role: member\n"));
    assert!(delete.contains("      x-write: true\n"));

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let delete_parameters = optional_block(delete, 6, "parameters").unwrap_or_default();
    for (component, name, location) in [
        ("ProjectId", "project", "path"),
        ("OrbId", "orb", "path"),
        ("RequiredIfMatch", "If-Match", "header"),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        // Path-item parameters apply to DELETE along with its own parameters.
        assert!(
            path_parameters
                .lines()
                .chain(delete_parameters.lines())
                .any(|line| line.trim_start() == reference),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: {location}\n      required: true\n"
        )));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        } else {
            assert!(schema.contains(concat!(r#"        pattern: ^"[\x21\x23-\x7e]+"$"#, "\n")));
        }
    }
    assert!(optional_block(delete, 6, "requestBody").is_none());

    let responses = block(delete, 6, "responses");
    let no_content = block(
        responses,
        8,
        &format!("'{}'", StatusCode::NO_CONTENT.as_u16()),
    );
    assert_eq!(
        no_content,
        "          $ref: '#/components/responses/NoContent'\n"
    );
    let no_content = block(block(components, 2, "responses"), 4, "NoContent");
    assert!(optional_block(no_content, 6, "content").is_none());
}
