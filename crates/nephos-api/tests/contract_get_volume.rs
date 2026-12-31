//! Verify getVolume request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes/{volume}";
const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const VOLUME_ID: &str = "0194861d-e520-7500-8000-000000000002";
const NODE_ID: &str = "0194861d-e520-7500-8000-000000000003";
const POOL_ID: &str = "0194861d-e520-7500-8000-000000000004";
const REQUEST_TAG: &str = "\"volume-v1\"";
const RESPONSE_TAG: &str = "\"volume-v2\"";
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
struct GetVolumePath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    volume: String,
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
struct Ref {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeState {
    Creating,
    Ready,
    Lost,
    Deleting,
    Unknown,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Attachment {
    InUse,
    Detached,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Volume {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    #[serde(deserialize_with = "uuid_string")]
    project_id: String,
    name: String,
    kind: VolumeKind,
    state: VolumeState,
    attachment: Attachment,
    size_gib: i64,
    node: Ref,
    pool: Ref,
    created_at: String,
}

#[test]
fn request_matches_contract() {
    let path = GetVolumePath {
        project: PROJECT_ID.into(),
        volume: VOLUME_ID.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_ID, "volume": VOLUME_ID}));
    assert_eq!(
        serde_json::from_value::<GetVolumePath>(encoded).unwrap(),
        path
    );

    let route = PATH
        .replace("{project}", &path.project)
        .replace("{volume}", &path.volume);
    let request = Request::get(format!("/api/v1{route}"))
        .header(header::IF_NONE_MATCH, REQUEST_TAG)
        .body(())
        .unwrap();
    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT_ID}/volumes/{VOLUME_ID}")
    );
    assert_eq!(request.headers()[header::IF_NONE_MATCH], REQUEST_TAG);
    assert!(!request.headers().contains_key(header::CONTENT_TYPE));

    let unconditional = Request::get(request.uri().clone()).body(()).unwrap();
    assert!(!unconditional.headers().contains_key(header::IF_NONE_MATCH));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let valid = json!({"project": PROJECT_ID, "volume": VOLUME_ID});
    for field in ["project", "volume"] {
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove(field).unwrap();
        assert!(
            serde_json::from_value::<GetVolumePath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = valid.clone();
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetVolumePath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = Volume {
        id: VOLUME_ID.into(),
        project_id: PROJECT_ID.into(),
        name: "synthetic-volume".into(),
        kind: VolumeKind::Data,
        state: VolumeState::Ready,
        attachment: Attachment::Detached,
        size_gib: 40,
        node: Ref {
            id: NODE_ID.into(),
            name: "synthetic-node".into(),
        },
        pool: Ref {
            id: POOL_ID.into(),
            name: "synthetic-pool".into(),
        },
        created_at: "2026-01-02T03:04:05Z".into(),
    };
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ETAG, RESPONSE_TAG)
        .body(serde_json::to_vec(&fixture).unwrap())
        .unwrap();

    assert_eq!(response.status().as_u16(), 200);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "application/json");
    assert_eq!(response.headers()[header::ETAG], RESPONSE_TAG);
    let encoded: Value = serde_json::from_slice(response.body()).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": VOLUME_ID, "project_id": PROJECT_ID, "name": "synthetic-volume",
            "kind": "data", "state": "ready", "attachment": "detached", "size_gib": 40,
            "node": {"id": NODE_ID, "name": "synthetic-node"},
            "pool": {"id": POOL_ID, "name": "synthetic-pool"},
            "created_at": "2026-01-02T03:04:05Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<Volume>(encoded.clone()).unwrap(),
        fixture
    );

    for field in REQUIRED_VOLUME_FIELDS {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field).unwrap();
        assert!(
            serde_json::from_value::<Volume>(missing).is_err(),
            "missing {field}"
        );
    }
    for reference in ["node", "pool"] {
        for field in ["id", "name"] {
            let mut missing = encoded.clone();
            missing[reference]
                .as_object_mut()
                .unwrap()
                .remove(field)
                .unwrap();
            assert!(
                serde_json::from_value::<Volume>(missing).is_err(),
                "missing {reference}.{field}"
            );
        }
    }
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
fn openapi_declares_get_volume_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.contains("      operationId: getVolume\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));
    assert!(!get.contains("\n      requestBody:"));

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    for (component, name, location) in [
        ("ProjectId", "project", "path"),
        ("VolumeId", "volume", "path"),
        ("IfNoneMatch", "If-None-Match", "header"),
    ] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || get
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.contains(&format!("      name: {name}\n")));
        assert!(parameter.contains(&format!("      in: {location}\n")));
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        assert_eq!(
            parameter.contains("      required: true\n"),
            location == "path"
        );
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, "'200'");
    let content = block(ok, 10, "content");
    let schema = block(block(content, 12, "application/json"), 14, "schema");
    assert!(schema.contains("                $ref: '#/components/schemas/Volume'\n"));
    let etag = block(block(ok, 10, "headers"), 12, "ETag");
    assert!(etag.contains("              $ref: '#/components/headers/ETag'\n"));

    let volume = block(block(components, 2, "schemas"), 4, "Volume");
    let required: Vec<_> = volume
        .split_once("      required:\n")
        .unwrap()
        .1
        .lines()
        .map_while(|line| line.strip_prefix("      - "))
        .collect();
    assert_eq!(required.len(), REQUIRED_VOLUME_FIELDS.len());
    for field in REQUIRED_VOLUME_FIELDS {
        assert!(required.contains(&field), "missing required field {field}");
    }
}
