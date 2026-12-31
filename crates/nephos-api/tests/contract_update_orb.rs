//! Verify updateOrb request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}";
const MERGE_PATCH: &str = "application/merge-patch+json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const NODE: &str = "0195fa62-4820-7000-8000-000000000003";
const VOLUME: &str = "0195fa62-4820-7000-8000-000000000004";
const OLD_ETAG: &str = "\"orb-v1\"";
const NEW_ETAG: &str = "\"orb-v2\"";
const NAME: &str = "updated-orb";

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
struct UpdateOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct UpdateOrbHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

type LabelsPatch = BTreeMap<String, Option<String>>;

fn valid_token_byte(byte: u8, allow_underscore: bool) -> bool {
    byte.is_ascii_lowercase()
        || byte.is_ascii_digit()
        || byte == b'-'
        || (allow_underscore && byte == b'_')
}

fn valid_name(value: &str, allow_underscore: bool) -> bool {
    value.len() <= 63
        && value.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && value
            .bytes()
            .all(|byte| valid_token_byte(byte, allow_underscore))
}

fn patch_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let name = String::deserialize(deserializer)?;
    if !valid_name(&name, false) {
        return Err(D::Error::custom("invalid Orb name"));
    }
    Ok(Some(name))
}

fn patch_labels<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Option<LabelsPatch>>, D::Error> {
    let labels = Option::<LabelsPatch>::deserialize(deserializer)?;
    if let Some(labels) = &labels {
        for (key, value) in labels {
            if !valid_name(key, true)
                || value.as_ref().is_some_and(|value| {
                    value.len() > 63 || !value.bytes().all(|byte| valid_token_byte(byte, true))
                })
            {
                return Err(D::Error::custom("invalid Orb label"));
            }
        }
    }
    Ok(Some(labels))
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct OrbUpdate {
    #[serde(
        default,
        deserialize_with = "patch_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    // Outer None omits the field. Inner None serializes an explicit JSON null.
    #[serde(
        default,
        deserialize_with = "patch_labels",
        skip_serializing_if = "Option::is_none"
    )]
    labels: Option<Option<LabelsPatch>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    device: Option<()>,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum OrbKind {
    Orb,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum WorkloadState {
    Pending,
    Creating,
    Running,
    Stopped,
    Unknown,
    Failed,
    Deleting,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Power {
    Running,
    Stopped,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, Serialize)]
struct AttachedVolume {
    id: Uuid,
    name: String,
    kind: VolumeKind,
    size_gib: i64,
    delete_with_workload: bool,
}

// Orb inherits the required Workload fields and adds volumes and etag.
#[derive(Debug, Deserialize, Serialize)]
struct Orb {
    id: Uuid,
    project_id: Uuid,
    kind: OrbKind,
    name: String,
    state: WorkloadState,
    desired_power: Power,
    millivcpu: u32,
    ram_mib: i64,
    home_node: ResourceRef,
    generation: i64,
    created_at: String,
    volumes: Vec<AttachedVolume>,
    etag: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    device: Option<Option<ResourceRef>>,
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
    let path: UpdateOrbPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let headers: UpdateOrbHeaders = round_trip(json!({"If-Match": OLD_ETAG}));
    let wire = json!({
        "name": NAME,
        "labels": {"stage": "test", "old_label": null},
        "device": null
    });
    let body: OrbUpdate = round_trip(wire.clone());
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    let request = Request::patch(format!("/api/v1{route}"))
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, MERGE_PATCH)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PATCH);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}")
    );
    assert_eq!(request.headers()[header::IF_MATCH], OLD_ETAG);
    assert_eq!(request.headers()[header::CONTENT_TYPE], MERGE_PATCH);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateOrbHeaders>(json!({}));
    round_trip::<OrbUpdate>(json!({}));
    round_trip::<OrbUpdate>(json!({"labels": null}));
}

#[test]
fn invalid_requests_are_rejected() {
    let path = json!({"project": PROJECT, "orb": ORB});
    reject_missing::<UpdateOrbPath>(&path, &["project", "orb"]);
    for field in ["project", "orb"] {
        let mut invalid = path.clone();
        invalid[field] = json!("bad-uuid");
        assert!(serde_json::from_value::<UpdateOrbPath>(invalid).is_err());
    }
    for header in [json!(null), json!(42)] {
        assert!(serde_json::from_value::<UpdateOrbHeaders>(json!({"If-Match": header})).is_err());
    }

    assert!(serde_json::from_slice::<OrbUpdate>(b"").is_err());
    for invalid in [
        Value::Null,
        json!({"name": null}),
        json!({"name": "Invalid_Name"}),
        json!({"name": "a".repeat(64)}),
        json!({"labels": {"Bad": "value"}}),
        json!({"labels": {"stage": "UPPER"}}),
        json!({"labels": {"stage": "x".repeat(64)}}),
        json!({"labels": {"stage": true}}),
        json!({"device": {"id": VOLUME}}),
        json!({"hostname": "read-only"}),
    ] {
        assert!(
            serde_json::from_value::<OrbUpdate>(invalid.clone()).is_err(),
            "invalid merge patch {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let wire = json!({
        "id": ORB,
        "project_id": PROJECT,
        "kind": "orb",
        "name": NAME,
        "state": "stopped",
        "desired_power": "stopped",
        "millivcpu": 2000,
        "ram_mib": 4096,
        "home_node": {"id": NODE, "name": "fixture-node"},
        "generation": 2,
        "created_at": "2026-01-02T03:04:05Z",
        "volumes": [{
            "id": VOLUME,
            "name": "fixture-root",
            "kind": "root",
            "size_gib": 32,
            "delete_with_workload": true
        }],
        "etag": NEW_ETAG,
        "device": null
    });
    let orb: Orb = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ETAG, &orb.etag)
        .body(serde_json::to_vec(&orb).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::ETAG], NEW_ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );

    let schemas = block(CONTRACT, 2, "schemas");
    let workload = block(schemas, 4, "Workload");
    let orb_schema = block(schemas, 4, "Orb");
    assert!(orb_schema.contains("- $ref: '#/components/schemas/Workload'\n"));
    let workload_required = required_fields(workload, "      ");
    let orb_required = required_fields(orb_schema, "        ");
    assert!(!workload_required.is_empty());
    assert_eq!(orb_required, ["volumes", "etag"]);
    reject_missing::<Orb>(&wire, &workload_required);
    reject_missing::<Orb>(&wire, &orb_required);
    reject_missing::<ResourceRef>(
        &wire["home_node"],
        &required_fields(block(schemas, 4, "Ref"), "      "),
    );
    reject_missing::<AttachedVolume>(
        &wire["volumes"][0],
        &required_fields(block(schemas, 4, "AttachedVolume"), "      "),
    );
    let mut invalid_kind = wire;
    invalid_kind["kind"] = json!("spark");
    assert!(serde_json::from_value::<Orb>(invalid_kind).is_err());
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

fn required_fields<'a>(schema: &'a str, indent: &str) -> Vec<&'a str> {
    let marker = format!("{indent}required:");
    let item = format!("{indent}- ");
    schema
        .lines()
        .skip_while(|line| *line != marker)
        .skip(1)
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_update_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let patch = block(path, 4, "patch");
    assert!(patch.starts_with("      operationId: updateOrb\n"));
    assert!(patch.contains("      x-min-role: member\n"));

    let parameters = block(CONTRACT, 2, "parameters");
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IfMatch", "If-Match", "header", false),
    ] {
        // Path-item parameters apply to PATCH as well as its own parameters.
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&reference))
                || patch
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&reference)),
            "missing effective parameter {name}"
        );
        let parameter = block(parameters, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }

    let request = block(patch, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(block(request, 10, MERGE_PATCH).contains("$ref: '#/components/schemas/OrbUpdate'"));
    let update = block(block(CONTRACT, 2, "schemas"), 4, "OrbUpdate");
    assert!(update.starts_with("      type: object\n"));
    assert!(required_fields(update, "      ").is_empty());
    assert!(update.contains("      additionalProperties: false\n"));
    let name = block(update, 8, "name");
    assert!(name.contains("          type: string\n"));
    assert!(name.contains("          pattern: ^[a-z][a-z0-9-]{0,62}$\n"));
    let labels = block(update, 8, "labels");
    assert!(labels.contains("          type:\n          - object\n          - 'null'\n"));
    assert!(labels.contains("            pattern: ^[a-z][a-z0-9_-]{0,62}$\n"));
    assert!(labels.contains("            type:\n            - string\n            - 'null'\n"));
    assert!(labels.contains("            pattern: ^[a-z0-9_-]{0,63}$\n"));
    assert!(block(update, 8, "device").starts_with("          type: 'null'\n"));

    let ok = block(patch, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(block(ok, 12, "application/json").contains("$ref: '#/components/schemas/Orb'"));
    assert!(block(ok, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
}
