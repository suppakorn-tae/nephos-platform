//! Verify updateVolume request and response fixtures against the API contract.

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/volumes/{volume}";
const MERGE_PATCH: &str = "application/merge-patch+json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000002";
const NODE: &str = "0195fa62-4820-7000-8000-000000000003";
const POOL: &str = "0195fa62-4820-7000-8000-000000000004";
const OLD_ETAG: &str = "\"volume-v1\"";
const NEW_ETAG: &str = "\"volume-v2\"";
const NAME: &str = "renamed-volume";

#[derive(Debug, Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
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

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn patch_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let name = String::deserialize(deserializer)?;
    if name.chars().count() > 63 {
        return Err(D::Error::custom("volume name exceeds 63 characters"));
    }
    Ok(Some(name))
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateVolumePath {
    project: Uuid,
    volume: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateVolumeHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct VolumeUpdate {
    #[serde(
        default,
        deserialize_with = "patch_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    delete_with_workload: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeState {
    Creating,
    Ready,
    Lost,
    Deleting,
    Unknown,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Attachment {
    InUse,
    Detached,
}

#[derive(Debug, Deserialize, Serialize)]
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
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    delete_with_workload: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), wire);
    fixture
}

fn reject_missing<T: DeserializeOwned>(wire: &Value, required: &[&str]) {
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
    let path: UpdateVolumePath = round_trip(json!({"project": PROJECT, "volume": VOLUME}));
    let headers: UpdateVolumeHeaders = round_trip(json!({"If-Match": OLD_ETAG}));
    let wire = json!({"name": NAME, "delete_with_workload": false});
    let body: VolumeUpdate = round_trip(wire.clone());
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{volume}", &path.volume.0);
    let request = Request::patch(format!("/api/v1{route}"))
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, MERGE_PATCH)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PATCH);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/volumes/{VOLUME}")
    );
    assert_eq!(request.headers()[header::IF_MATCH], OLD_ETAG);
    assert_eq!(request.headers()[header::CONTENT_TYPE], MERGE_PATCH);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateVolumeHeaders>(json!({}));
    round_trip::<VolumeUpdate>(json!({}));
    round_trip::<VolumeUpdate>(json!({"name": "é".repeat(63)}));
    round_trip::<VolumeUpdate>(json!({"delete_with_workload": true}));
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let wire = json!({"project": PROJECT, "volume": VOLUME});
    reject_missing::<UpdateVolumePath>(&wire, &["project", "volume"]);
    for field in ["project", "volume"] {
        for invalid in [json!("not-a-uuid"), json!(42), Value::Null] {
            let mut path = wire.clone();
            path[field] = invalid;
            assert!(
                serde_json::from_value::<UpdateVolumePath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn invalid_request_header_and_body_are_rejected() {
    for invalid in [Value::Null, json!(42)] {
        assert!(
            serde_json::from_value::<UpdateVolumeHeaders>(json!({"If-Match": invalid})).is_err()
        );
    }
    assert!(serde_json::from_slice::<VolumeUpdate>(b"").is_err());
    for invalid in [
        Value::Null,
        json!({"name": null}),
        json!({"name": "é".repeat(64)}),
        json!({"delete_with_workload": null}),
        json!({"delete_with_workload": "false"}),
    ] {
        assert!(
            serde_json::from_value::<VolumeUpdate>(invalid.clone()).is_err(),
            "invalid merge patch {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "id": VOLUME,
        "project_id": PROJECT,
        "name": NAME,
        "kind": "data",
        "state": "ready",
        "attachment": "in_use",
        "size_gib": 40,
        "node": {"id": NODE, "name": "synthetic-node"},
        "pool": {"id": POOL, "name": "synthetic-pool"},
        "created_at": "2026-01-02T03:04:05Z",
        "delete_with_workload": false,
        "etag": NEW_ETAG
    });
    let volume: Volume = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ETAG, volume.etag.as_deref().unwrap())
        .body(serde_json::to_vec(&volume).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "application/json");
    assert_eq!(response.headers()[header::ETAG], NEW_ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );

    let schemas = block(block(CONTRACT, 0, "components"), 2, "schemas");
    let required = required_fields(block(schemas, 4, "Volume"));
    assert_eq!(
        required,
        [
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
        ]
    );
    reject_missing::<Volume>(&wire, &required);
    let ref_required = required_fields(block(schemas, 4, "Ref"));
    assert_eq!(ref_required, ["id", "name"]);
    for field in ["node", "pool"] {
        reject_missing::<ResourceRef>(&wire[field], &ref_required);
    }
}

// Read blocks from the generated YAML using its stable indentation.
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

fn required_fields(schema: &str) -> Vec<&str> {
    schema
        .lines()
        .skip_while(|line| *line != "      required:")
        .skip(1)
        .map_while(|line| line.strip_prefix("      - "))
        .collect()
}

fn declares_parameter(scope: &str, indent: usize, component: &str) -> bool {
    let marker = format!("{:indent$}parameters:", "");
    let item = format!("{:indent$}- ", "");
    let reference = format!("$ref: '#/components/parameters/{component}'");
    scope
        .lines()
        .skip_while(|line| *line != marker)
        .skip(1)
        .map_while(|line| line.strip_prefix(&item))
        .any(|line| line == reference)
}

#[test]
fn openapi_declares_update_volume_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let patch = block(path, 4, "patch");
    assert!(patch.contains("      operationId: updateVolume\n"));
    assert!(patch.contains("      x-min-role: member\n"));
    assert!(patch.contains("      x-write: true\n"));

    let components = block(CONTRACT, 0, "components");
    let parameters = block(components, 2, "parameters");
    for (component, name, location) in [
        ("ProjectId", "project", "path"),
        ("VolumeId", "volume", "path"),
        ("IfMatch", "If-Match", "header"),
    ] {
        assert!(
            declares_parameter(path, 4, component) || declares_parameter(patch, 6, component),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.contains(&format!("      name: {name}\n")));
        assert!(parameter.contains(&format!("      in: {location}\n")));
        assert_eq!(
            parameter.contains("      required: true\n"),
            location == "path"
        );
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }

    let request = block(patch, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    let content = block(request, 8, "content");
    let schema = block(block(content, 10, MERGE_PATCH), 12, "schema");
    assert!(schema.contains("              $ref: '#/components/schemas/VolumeUpdate'\n"));

    let update = block(block(components, 2, "schemas"), 4, "VolumeUpdate");
    assert!(update.contains("      type: object\n"));
    assert!(required_fields(update).is_empty());
    let properties = block(update, 6, "properties");
    let name = block(properties, 8, "name");
    assert!(name.contains("          type: string\n"));
    assert!(name.contains("          maxLength: 63\n"));
    assert!(block(properties, 8, "delete_with_workload").contains("          type: boolean\n"));

    let ok = block(block(patch, 6, "responses"), 8, "'200'");
    let content = block(ok, 10, "content");
    let schema = block(block(content, 12, "application/json"), 14, "schema");
    assert!(schema.contains("                $ref: '#/components/schemas/Volume'\n"));
    let etag = block(block(ok, 10, "headers"), 12, "ETag");
    assert!(etag.contains("              $ref: '#/components/headers/ETag'\n"));
}
