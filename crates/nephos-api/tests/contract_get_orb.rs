//! Verify getOrb request and response fixtures against the API contract.

use axum::http::{HeaderValue, Method, StatusCode};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT_ID: &str = "0194861d-e520-7500-8000-000000000001";
const ORB_ID: &str = "0194861d-e520-7500-8000-000000000002";
const NODE_ID: &str = "0194861d-e520-7500-8000-000000000003";
const ROOT_VOLUME_ID: &str = "0194861d-e520-7500-8000-000000000004";
const DATA_VOLUME_ID: &str = "0194861d-e520-7500-8000-000000000005";
const SSH_KEY_ID: &str = "0194861d-e520-7500-8000-000000000006";
const REQUEST_TAG: &str = "\"orb-v1\"";
const RESPONSE_TAG: &str = "\"orb-v2\"";

// The viewer-level conditional GET has no request body.
struct GetOrbRequest {
    method: Method,
    path: GetOrbPath,
    headers: GetOrbHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetOrbPath {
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
struct GetOrbHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct SshKeyRef {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum OrbKind {
    Orb,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Power {
    Running,
    Stopped,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AttachedVolume {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
    kind: VolumeKind,
    size_gib: i64,
    delete_with_workload: bool,
}

// Orb inherits the required Workload fields and adds volumes and etag.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Orb {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    #[serde(deserialize_with = "uuid_string")]
    project_id: String,
    kind: OrbKind,
    name: String,
    state: WorkloadState,
    desired_power: Power,
    millivcpu: u32,
    ram_mib: i64,
    home_node: Ref,
    generation: i64,
    created_at: String,
    volumes: Vec<AttachedVolume>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ssh_keys: Option<Vec<SshKeyRef>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    has_ssh_password: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    console_autologin: Option<bool>,
    etag: String,
    #[serde(flatten, deserialize_with = "orb_read_options")]
    options: Map<String, Value>,
}

// Preserve optional Workload and Orb fields covered by the OpenAPI validator.
fn orb_read_options<'de, D: Deserializer<'de>>(d: D) -> Result<Map<String, Value>, D::Error> {
    const ALLOWED: &[&str] = &[
        "hostname",
        "labels",
        "state_message",
        "size",
        "max_millivcpu",
        "max_ram_mib",
        "node_picked_by_user",
        "observed_generation",
        "interface",
        "created_by",
        "updated_at",
        "reported_at",
        "image",
        "recipes",
        "device",
        "backup_policy",
        "connect",
    ];
    let options = Map::<String, Value>::deserialize(d)?;
    if let Some(field) = options
        .keys()
        .find(|field| !ALLOWED.contains(&field.as_str()))
    {
        return Err(D::Error::unknown_field(field, ALLOWED));
    }
    Ok(options)
}

#[test]
fn request_matches_contract() {
    let request = GetOrbRequest {
        method: Method::GET,
        path: GetOrbPath {
            project: PROJECT_ID.into(),
            orb: ORB_ID.into(),
        },
        headers: GetOrbHeaders {
            if_none_match: Some(REQUEST_TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/orbs/{}",
            request.path.project, request.path.orb
        ),
        format!("/api/v1/projects/{PROJECT_ID}/orbs/{ORB_ID}")
    );
    assert!(request.body.is_none());

    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"project": PROJECT_ID, "orb": ORB_ID}));
    assert_eq!(
        serde_json::from_value::<GetOrbPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": REQUEST_TAG}));
    assert_eq!(
        serde_json::from_value::<GetOrbHeaders>(headers).unwrap(),
        request.headers
    );
    let omitted = serde_json::from_value::<GetOrbHeaders>(json!({})).unwrap();
    assert_eq!(omitted.if_none_match, None);
    assert_eq!(serde_json::to_value(omitted).unwrap(), json!({}));
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for field in ["project", "orb"] {
        let mut missing = json!({"project": PROJECT_ID, "orb": ORB_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<GetOrbPath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT_ID, "orb": ORB_ID});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetOrbPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
    for invalid in [json!(42), json!(null)] {
        assert!(
            serde_json::from_value::<GetOrbHeaders>(json!({"If-None-Match": invalid})).is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = Orb {
        id: ORB_ID.into(),
        project_id: PROJECT_ID.into(),
        kind: OrbKind::Orb,
        name: "synthetic-orb".into(),
        state: WorkloadState::Running,
        desired_power: Power::Running,
        millivcpu: 2000,
        ram_mib: 4096,
        home_node: Ref {
            id: NODE_ID.into(),
            name: "synthetic-node".into(),
        },
        generation: 2,
        created_at: "2026-01-02T03:04:05Z".into(),
        volumes: vec![
            AttachedVolume {
                id: ROOT_VOLUME_ID.into(),
                name: "synthetic-root".into(),
                kind: VolumeKind::Root,
                size_gib: 20,
                delete_with_workload: true,
            },
            AttachedVolume {
                id: DATA_VOLUME_ID.into(),
                name: "synthetic-data".into(),
                kind: VolumeKind::Data,
                size_gib: 40,
                delete_with_workload: false,
            },
        ],
        ssh_keys: None,
        has_ssh_password: Some(false),
        console_autologin: Some(true),
        etag: RESPONSE_TAG.into(),
        options: Map::new(),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": ORB_ID, "project_id": PROJECT_ID, "kind": "orb", "name": "synthetic-orb",
            "state": "running", "desired_power": "running", "millivcpu": 2000, "ram_mib": 4096,
            "home_node": {"id": NODE_ID, "name": "synthetic-node"},
            "generation": 2, "created_at": "2026-01-02T03:04:05Z",
            "volumes": [
                {"id": ROOT_VOLUME_ID, "name": "synthetic-root", "kind": "root",
                 "size_gib": 20, "delete_with_workload": true},
                {"id": DATA_VOLUME_ID, "name": "synthetic-data", "kind": "data",
                 "size_gib": 40, "delete_with_workload": false}
            ],
            "has_ssh_password": false,
            "console_autologin": true,
            "etag": RESPONSE_TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<Orb>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(HeaderValue::from_str(&fixture.etag).unwrap(), RESPONSE_TAG);

    let mut with_keys = encoded.clone();
    with_keys["ssh_keys"] = json!([{"id": SSH_KEY_ID, "name": "synthetic-key"}]);
    let orb_with_keys = serde_json::from_value::<Orb>(with_keys.clone()).unwrap();
    assert_eq!(serde_json::to_value(orb_with_keys).unwrap(), with_keys);
    for field in ["ssh_password_hash", "generated_private_key"] {
        let mut invalid = with_keys.clone();
        invalid["ssh_keys"][0][field] = json!("synthetic-secret");
        assert!(
            serde_json::from_value::<Orb>(invalid).is_err(),
            "accepted ssh_keys[0].{field}"
        );
    }

    for field in [
        "id",
        "project_id",
        "kind",
        "name",
        "state",
        "desired_power",
        "millivcpu",
        "ram_mib",
        "home_node",
        "generation",
        "created_at",
        "volumes",
        "etag",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Orb>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "kind", "size_gib", "delete_with_workload"] {
        let mut missing = encoded.clone();
        missing["volumes"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Orb>(missing).is_err(),
            "missing volumes[0].{field}"
        );
    }
    let mut legacy = encoded.clone();
    for field in ["has_ssh_password", "console_autologin"] {
        legacy.as_object_mut().unwrap().remove(field);
    }
    let legacy_orb = serde_json::from_value::<Orb>(legacy.clone()).unwrap();
    assert_eq!(legacy_orb.has_ssh_password, None);
    assert_eq!(legacy_orb.console_autologin, None);
    assert_eq!(serde_json::to_value(legacy_orb).unwrap(), legacy);
    for (field, value) in [
        ("has_ssh_password", json!("true")),
        ("console_autologin", json!(null)),
        ("has_console_password", json!(true)),
        ("ssh_password", json!("synthetic-password")),
        ("ssh_password_hash", json!("synthetic-hash")),
    ] {
        let mut invalid = encoded.clone();
        invalid[field] = value;
        assert!(serde_json::from_value::<Orb>(invalid).is_err());
    }
    let mut invalid_kind = encoded;
    invalid_kind["kind"] = json!("spark");
    assert!(serde_json::from_value::<Orb>(invalid_kind).is_err());
}
