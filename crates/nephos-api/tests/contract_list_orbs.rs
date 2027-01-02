//! Verify listOrbs request and response fixtures against the OpenAPI contract.

use axum::{
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::{Map, Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const NODE: &str = "00000000-0000-7000-8000-000000000002";
const ORB: &str = "00000000-0000-7000-8000-000000000003";
const VOLUME: &str = "00000000-0000-7000-8000-000000000004";
const SSH_KEY: &str = "00000000-0000-7000-8000-000000000005";

// ProjectId resolves to a required UUID path parameter for the viewer GET.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListOrbsPath {
    project: Uuid,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "String")]
struct Uuid(String);

impl TryFrom<String> for Uuid {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        let groups = value.split('-');
        if groups.clone().count() == 5
            && groups.zip([8, 4, 4, 4, 12]).all(|(group, length)| {
                group.len() == length && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            Ok(Self(value))
        } else {
            Err("expected UUID string")
        }
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListOrbsQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    page_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "order_by",
        skip_serializing_if = "Option::is_none"
    )]
    order_by: Option<String>,
    #[serde(
        default,
        deserialize_with = "query_text",
        skip_serializing_if = "Option::is_none"
    )]
    q: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    state: Option<Vec<WorkloadState>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    node: Option<Uuid>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    label: Option<Vec<LabelFilter>>,
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u16>, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("expected page_size from 1 to 500"));
    }
    Ok(Some(value))
}

fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value.as_str(), None),
    };
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn query_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 128 {
        return Err(D::Error::custom("q exceeds 128 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "String")]
struct LabelFilter(String);

impl TryFrom<String> for LabelFilter {
    type Error = &'static str;

    fn try_from(filter: String) -> Result<Self, Self::Error> {
        let (key, value) = filter.split_once(':').ok_or("expected key:value label")?;
        let label_byte = |byte: u8| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'_' | b'-')
        };
        if !key.starts_with(|ch: char| ch.is_ascii_lowercase())
            || key.len() > 63
            || value.len() > 63
            || !key.bytes().chain(value.bytes()).all(label_byte)
        {
            return Err("invalid label key or value");
        }
        Ok(Self(filter))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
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
#[serde(rename_all = "lowercase")]
enum Power {
    Running,
    Stopped,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum WorkloadKind {
    Orb,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct SshKeyRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum VolumeKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AttachedVolume {
    id: Uuid,
    name: String,
    kind: VolumeKind,
    size_gib: i64,
    delete_with_workload: bool,
}

// Orb combines Workload's required fields with volumes and etag.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Orb {
    id: Uuid,
    project_id: Uuid,
    kind: WorkloadKind,
    name: String,
    state: WorkloadState,
    desired_power: Power,
    #[serde(deserialize_with = "orb_millivcpu")]
    millivcpu: u32,
    ram_mib: i64,
    home_node: ResourceRef,
    generation: i64,
    created_at: String,
    volumes: Vec<AttachedVolume>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    ssh_keys: Option<Vec<SshKeyRef>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    has_ssh_password: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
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

fn orb_millivcpu<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if value == 0 || !value.is_multiple_of(1000) {
        return Err(D::Error::custom("expected positive whole Orb vCPUs"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OrbList {
    items: Vec<Orb>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn orb_fixture() -> Value {
    json!({
        "id": ORB,
        "project_id": PROJECT,
        "kind": "orb",
        "name": "synthetic-worker",
        "state": "running",
        "desired_power": "running",
        "millivcpu": 2000,
        "ram_mib": 2048,
        "home_node": {"id": NODE, "name": "synthetic-node"},
        "generation": 1,
        "created_at": "2026-12-19T08:22:00Z",
        "volumes": [{
            "id": VOLUME,
            "name": "synthetic-root",
            "kind": "root",
            "size_gib": 20,
            "delete_with_workload": true
        }],
        "has_ssh_password": true,
        "console_autologin": false,
        "etag": "\"synthetic-orb-v1\""
    })
}

#[tokio::test]
async fn request_matches_contract() {
    let path = ListOrbsPath {
        project: Uuid(PROJECT.into()),
    };
    let path_params = json!({"project": PROJECT});
    assert_eq!(serde_json::to_value(&path).unwrap(), path_params);
    assert_eq!(
        serde_json::from_value::<ListOrbsPath>(path_params).unwrap(),
        path
    );

    let query = ListOrbsQuery {
        page_size: Some(1),
        page_token: Some("synthetic-page-2".into()),
        order_by: Some("name asc".into()),
        q: Some("worker".into()),
        state: Some(vec![WorkloadState::Running, WorkloadState::Stopped]),
        node: Some(Uuid(NODE.into())),
        label: Some(vec![
            LabelFilter("env:test".into()),
            LabelFilter("team:qa".into()),
        ]),
    };
    let query_params = json!({
        "page_size": 1, "page_token": "synthetic-page-2", "order_by": "name asc", "q": "worker",
        "state": ["running", "stopped"], "node": NODE, "label": ["env:test", "team:qa"]
    });
    assert_eq!(serde_json::to_value(&query).unwrap(), query_params);
    assert_eq!(
        serde_json::from_value::<ListOrbsQuery>(query_params).unwrap(),
        query
    );

    // OpenAPI form encoding joins state values and repeats the label key.
    let wire_query = format!(
        "page_size=1&page_token=synthetic-page-2&order_by=name%20asc&q=worker&state=running,stopped&node={NODE}&label=env%3Atest&label=team%3Aqa"
    );
    let request = Request::get(format!(
        "/api/v1/projects/{}/orbs?{wire_query}",
        path.project.0
    ))
    .body(Body::empty())
    .unwrap();
    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs")
    );
    assert_eq!(request.uri().query(), Some(wire_query.as_str()));
    assert!(to_bytes(request.into_body(), 0).await.unwrap().is_empty());

    let empty = serde_json::from_value::<ListOrbsQuery>(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for invalid in [json!({}), json!({"project": "not-a-uuid"})] {
        assert!(serde_json::from_value::<ListOrbsPath>(invalid).is_err());
    }
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_token": null}),
        json!({"order_by": "name sideways"}),
        json!({"q": "x".repeat(129)}),
        json!({"state": ["running", "ready"]}),
        json!({"node": "not-a-uuid"}),
        json!({"label": ["env:test", "invalid"]}),
    ] {
        assert!(
            serde_json::from_value::<ListOrbsQuery>(invalid.clone()).is_err(),
            "accepted invalid query parameters {invalid}"
        );
    }
}

#[tokio::test]
async fn success_response_matches_contract() {
    let mut legacy = orb_fixture();
    legacy.as_object_mut().unwrap().remove("has_ssh_password");
    legacy.as_object_mut().unwrap().remove("console_autologin");
    let mut with_keys = orb_fixture();
    with_keys["ssh_keys"] = json!([{"id": SSH_KEY, "name": "synthetic-key"}]);
    let fixture = json!({
        "items": [with_keys, legacy],
        "total_size": 3,
        "next_page_token": "synthetic-page-3"
    });
    let page = serde_json::from_value::<OrbList>(fixture.clone()).unwrap();
    let response = (
        StatusCode::OK,
        [(CONTENT_TYPE, "application/json")],
        serde_json::to_vec(&page).unwrap(),
    )
        .into_response();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");
    let body = to_bytes(response.into_body(), 4096).await.unwrap();
    assert_eq!(serde_json::from_slice::<Value>(&body).unwrap(), fixture);
    for field in ["ssh_password_hash", "generated_private_key"] {
        let mut invalid = fixture.clone();
        invalid["items"][0]["ssh_keys"][0][field] = json!("synthetic-secret");
        assert!(
            serde_json::from_value::<OrbList>(invalid).is_err(),
            "accepted items[0].ssh_keys[0].{field}"
        );
    }

    for fixture in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let page = serde_json::from_value::<OrbList>(fixture).unwrap();
        assert!(page.items.is_empty());
        assert_eq!(page.next_page_token, None);
    }
}

#[test]
fn response_requires_page_and_orb_fields() {
    for invalid in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(serde_json::from_value::<OrbList>(invalid).is_err());
    }

    let fixture = orb_fixture();
    for field in fixture.as_object().unwrap().keys() {
        if matches!(field.as_str(), "has_ssh_password" | "console_autologin") {
            continue;
        }
        let mut orb = fixture.clone();
        orb.as_object_mut().unwrap().remove(field);
        let page = json!({"items": [orb], "total_size": 1});
        assert!(
            serde_json::from_value::<OrbList>(page).is_err(),
            "accepted Orb without {field}"
        );
    }
    for (field, value) in [
        ("has_ssh_password", json!(null)),
        ("console_autologin", json!("true")),
        ("has_console_password", json!(true)),
        ("ssh", json!({"password": "synthetic-password"})),
    ] {
        let mut invalid = fixture.clone();
        invalid[field] = value;
        let page = json!({"items": [invalid], "total_size": 1});
        assert!(serde_json::from_value::<OrbList>(page).is_err());
    }
    let mut wrong_kind = fixture;
    wrong_kind["kind"] = json!("spark");
    let page = json!({"items": [wrong_kind], "total_size": 1});
    assert!(serde_json::from_value::<OrbList>(page).is_err());
}
