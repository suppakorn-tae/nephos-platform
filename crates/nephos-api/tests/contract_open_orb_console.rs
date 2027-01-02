//! Verify openOrbConsole request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, Version, header};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/console";
const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const ORB_ID: &str = "0194861d-e520-7500-8000-000000000002";
const SUBPROTOCOL: &str = "nephos.console.v1";
const WEBSOCKET_KEY: &str = "dGhlIHNhbXBsZSBub25jZQ==";
const WEBSOCKET_ACCEPT: &str = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=";

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OpenOrbConsolePath {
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OpenOrbConsoleQuery {
    #[serde(
        default,
        deserialize_with = "optional_bool",
        skip_serializing_if = "Option::is_none"
    )]
    read_only: Option<bool>,
}

fn optional_bool<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<bool>, D::Error> {
    bool::deserialize(deserializer).map(Some)
}

#[test]
fn request_matches_contract() {
    let path = OpenOrbConsolePath {
        project: PROJECT_ID.into(),
        orb: ORB_ID.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_ID, "orb": ORB_ID}));
    assert_eq!(
        serde_json::from_value::<OpenOrbConsolePath>(encoded).unwrap(),
        path
    );
    let route = PATH
        .replace("{project}", &path.project)
        .replace("{orb}", &path.orb);

    for (read_only, encoded, expected_query) in [
        (
            Some(true),
            json!({"read_only": true}),
            Some("read_only=true"),
        ),
        (
            Some(false),
            json!({"read_only": false}),
            Some("read_only=false"),
        ),
        (None, json!({}), None),
    ] {
        let query = OpenOrbConsoleQuery { read_only };
        assert_eq!(serde_json::to_value(&query).unwrap(), encoded);
        assert_eq!(
            serde_json::from_value::<OpenOrbConsoleQuery>(encoded).unwrap(),
            query
        );

        let mut uri = format!("/api/v1{route}");
        if let Some(read_only) = query.read_only {
            uri.push_str(&format!("?read_only={read_only}"));
        }
        let request = Request::get(uri)
            .version(Version::HTTP_11)
            .header(header::HOST, "cluster.example.test")
            .header(header::CONNECTION, "Upgrade")
            .header(header::UPGRADE, "websocket")
            .header(header::SEC_WEBSOCKET_VERSION, "13")
            .header(header::SEC_WEBSOCKET_KEY, WEBSOCKET_KEY)
            .header(header::SEC_WEBSOCKET_PROTOCOL, SUBPROTOCOL)
            .body(())
            .unwrap();

        assert_eq!(request.method(), Method::GET);
        assert_eq!(
            request.uri().path(),
            format!("/api/v1/projects/{PROJECT_ID}/orbs/{ORB_ID}/console")
        );
        assert_eq!(request.uri().query(), expected_query);
        assert_eq!(
            request.headers()[header::SEC_WEBSOCKET_PROTOCOL],
            SUBPROTOCOL
        );
        assert!(!request.headers().contains_key(header::CONTENT_TYPE));
    }
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let valid = json!({"project": PROJECT_ID, "orb": ORB_ID});
    for field in ["project", "orb"] {
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove(field).unwrap();
        assert!(
            serde_json::from_value::<OpenOrbConsolePath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = valid.clone();
            path[field] = invalid;
            assert!(
                serde_json::from_value::<OpenOrbConsolePath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_query_parameters_are_rejected() {
    for invalid in [json!("sometimes"), json!(42), json!(null)] {
        assert!(
            serde_json::from_value::<OpenOrbConsoleQuery>(json!({"read_only": invalid})).is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let response = Response::builder()
        .status(StatusCode::SWITCHING_PROTOCOLS)
        .version(Version::HTTP_11)
        .header(header::CONNECTION, "Upgrade")
        .header(header::UPGRADE, "websocket")
        .header(header::SEC_WEBSOCKET_ACCEPT, WEBSOCKET_ACCEPT)
        .header(header::SEC_WEBSOCKET_PROTOCOL, SUBPROTOCOL)
        .body(())
        .unwrap();

    assert_eq!(response.status().as_u16(), 101);
    assert_eq!(response.headers()[header::CONNECTION], "Upgrade");
    assert_eq!(response.headers()[header::UPGRADE], "websocket");
    assert_eq!(
        response.headers()[header::SEC_WEBSOCKET_PROTOCOL],
        SUBPROTOCOL
    );
    assert!(!response.headers().contains_key(header::CONTENT_TYPE));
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
fn openapi_declares_open_orb_console_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.contains("      operationId: openOrbConsole\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(get.contains("      x-strata:\n      - ConsoleService.Attach\n"));
    assert!(get.contains("Console access is independent of SSH methods and console_autologin."));
    assert!(get.contains("unknown legacy policy gives no autologin guarantee"));
    assert!(
        get.split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .contains("pending or creating Orbs regardless of client flags")
    );
    assert!(get.contains("Close on lost authorization."));
    assert!(!get.contains("\n      requestBody:"));
    assert_eq!(get.matches("        in: query\n").count(), 1);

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

    let (_, query) = get.split_once("\n      - name: read_only\n").unwrap();
    let len = query
        .split_inclusive('\n')
        .take_while(|line| line.starts_with("        "))
        .map(str::len)
        .sum();
    let query = &query[..len];
    assert!(query.starts_with("        in: query\n"));
    assert!(!query.contains("        required: true"));
    let schema = block(query, 8, "schema");
    assert!(schema.contains("          type: boolean\n"));
    assert!(schema.contains("          default: false\n"));

    let responses = block(get, 6, "responses");
    let switching = block(responses, 8, "'101'");
    assert!(
        !switching
            .lines()
            .any(|line| line.starts_with("          content:"))
    );
    assert!(switching.contains(&format!(
        "Switching protocols to WebSocket (subprotocol {SUBPROTOCOL})"
    )));
    assert!(switching.contains("Binary frames carry raw serial bytes both ways"));
    assert!(switching.contains("text frames carry JSON control messages"));
}
