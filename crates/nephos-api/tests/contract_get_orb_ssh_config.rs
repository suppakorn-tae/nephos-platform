//! Verify getOrbSshConfig request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/ssh-config";
const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const ORB_ID: &str = "0194861d-e520-7500-8000-000000000002";
const CONTENT_TYPE: &str = "text/plain";

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetOrbSshConfigPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    orb: String,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID string"));
    }
    Ok(value)
}

#[test]
fn request_matches_contract() {
    let path = GetOrbSshConfigPath {
        project: PROJECT_ID.into(),
        orb: ORB_ID.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_ID, "orb": ORB_ID}));
    assert_eq!(
        serde_json::from_value::<GetOrbSshConfigPath>(encoded).unwrap(),
        path
    );

    let route = PATH
        .replace("{project}", &path.project)
        .replace("{orb}", &path.orb);
    let request = Request::get(format!("/api/v1{route}")).body(()).unwrap();
    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT_ID}/orbs/{ORB_ID}/ssh-config")
    );
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let valid = json!({"project": PROJECT_ID, "orb": ORB_ID});
    for field in ["project", "orb"] {
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove(field).unwrap();
        assert!(
            serde_json::from_value::<GetOrbSshConfigPath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = valid.clone();
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetOrbSshConfigPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = "Host synthetic-orb\n    HostName 192.0.2.10\n    User synthetic-user\n";
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, CONTENT_TYPE)
        .body(fixture.as_bytes())
        .unwrap();

    assert_eq!(response.status().as_u16(), 200);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "text/plain");
    let body = std::str::from_utf8(response.body()).unwrap();
    assert_eq!(body, fixture);
    assert!(body.starts_with("Host synthetic-orb\n"));
}

// Read blocks using the generated OpenAPI document's stable indentation.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    let marker = format!("{:indent$}{key}:\n", "");
    let content = source
        .strip_prefix(&marker)
        .or_else(|| {
            source
                .split_once(&format!("\n{marker}"))
                .map(|(_, body)| body)
        })
        .unwrap_or_else(|| panic!("missing OpenAPI block {key}"));
    let prefix = " ".repeat(indent + 2);
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&prefix))
        .map(str::len)
        .sum();
    &content[..len]
}

#[test]
fn openapi_declares_get_orb_ssh_config_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.contains("      operationId: getOrbSshConfig\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(!get.contains("\n      requestBody:"));

    let parameters = block(block(CONTRACT, 0, "components"), 2, "parameters");
    for (component, name) in [("ProjectId", "project"), ("OrbId", "orb")] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || get
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective path parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.contains(&format!("      name: {name}\n")));
        assert!(parameter.contains("      in: path\n"));
        assert!(parameter.contains("      required: true\n"));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        assert!(schema.contains("        format: uuid\n"));
    }

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, "'200'");
    assert!(
        ok.split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .contains(
                "Contains connection settings only, independent of the selected SSH methods."
            )
    );
    let content = block(ok, 10, "content");
    let schema = block(block(content, 12, CONTENT_TYPE), 14, "schema");
    assert!(schema.contains("                type: string\n"));
}
