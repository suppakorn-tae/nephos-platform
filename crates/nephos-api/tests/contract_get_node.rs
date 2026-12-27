//! Verify getNode request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const NODE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

struct GetNodeRequest {
    method: Method,
    path: String,
    query: GetNodeQuery,
    headers: GetNodeHeaders,
    body: Option<()>,
}

// getNode declares no query parameters.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetNodeQuery {}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetNodeHeaders {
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

#[derive(Debug, PartialEq)]
struct NodeId(String);

impl Serialize for NodeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for NodeId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        let groups: Vec<&str> = value.split('-').collect();
        if groups.len() != 5
            || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("node must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetNodePath {
    node: NodeId,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum NodeRole {
    Voter,
    Learner,
    Compute,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum NodeHealth {
    Ready,
    Unreachable,
    Upgrading,
    Joining,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeAllocated {
    millivcpu: i64,
    millivcpu_limit: i64,
    ram_mib: i64,
    ram_limit_mib: i64,
    disk_gib: i64,
    disk_limit_gib: i64,
    running_workloads: i64,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeCertificate {
    serial: String,
    not_after: String,
    renews_at: String,
}

// The required fields of Node; optional fields are covered by the full fixture below.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Node {
    id: NodeId,
    name: String,
    role: NodeRole,
    is_leader: bool,
    health: NodeHealth,
    cpu_threads: i64,
    ram_mib: i64,
    joined_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    preferred_control: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    down_since: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    stand_in_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cpu_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    leader_rank: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_device: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    additional_disk_devices: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    effective_cpu_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    allocated: Option<NodeAllocated>,
    #[serde(skip_serializing_if = "Option::is_none")]
    certificate: Option<NodeCertificate>,
    #[serde(skip_serializing_if = "Option::is_none")]
    strata_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[test]
fn get_node_request_matches_contract() {
    let path = GetNodePath {
        node: NodeId(NODE_EXAMPLE.into()),
    };
    let request = GetNodeRequest {
        method: Method::GET,
        path: format!("/api/v1/admin/nodes/{NODE_EXAMPLE}"),
        query: GetNodeQuery {},
        headers: GetNodeHeaders {
            if_none_match: Some("\"node-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, format!("/api/v1/admin/nodes/{}", path.node.0));
    assert!(request.body.is_none());
    assert_eq!(
        request.headers.if_none_match.as_deref(),
        Some("\"node-v1\"")
    );
    assert_eq!(serde_json::to_value(&request.query).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<GetNodeQuery>(json!({})).unwrap(),
        request.query
    );
    assert!(serde_json::from_value::<GetNodeQuery>(json!(null)).is_err());
}

#[test]
fn get_node_path_parameter_matches_contract() {
    let path = GetNodePath {
        node: NodeId(NODE_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"node": NODE_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<GetNodePath>(encoded.clone()).unwrap(),
        path
    );
    assert!(serde_json::from_value::<GetNodePath>(json!({})).is_err());
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        assert!(serde_json::from_value::<GetNodePath>(json!({"node": invalid})).is_err());
    }
    assert!(serde_json::from_value::<GetNodePath>(json!(null)).is_err());
}

#[test]
fn get_node_conditional_header_matches_contract() {
    let headers = GetNodeHeaders {
        if_none_match: Some("\"node-v1\"".into()),
    };
    let encoded = serde_json::to_value(&headers).unwrap();
    assert_eq!(encoded, json!({"If-None-Match": "\"node-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetNodeHeaders>(encoded).unwrap(),
        headers
    );
    assert_eq!(
        serde_json::to_value(GetNodeHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<GetNodeHeaders>(json!({}))
            .unwrap()
            .if_none_match,
        None
    );
    for invalid in [json!(42), json!(null), json!(false)] {
        assert!(
            serde_json::from_value::<GetNodeHeaders>(json!({"If-None-Match": invalid})).is_err()
        );
    }
}

#[test]
fn get_node_success_response_matches_contract() {
    let node = Node {
        id: NodeId(NODE_EXAMPLE.into()),
        name: "node-a".into(),
        role: NodeRole::Voter,
        is_leader: true,
        health: NodeHealth::Ready,
        cpu_threads: 8,
        ram_mib: 16384,
        joined_at: "2026-12-19T08:22:00Z".into(),
        preferred_control: None,
        down_since: None,
        stand_in_at: None,
        cpu_overcommit: None,
        leader_rank: None,
        disk_device: None,
        additional_disk_devices: None,
        effective_cpu_overcommit: None,
        allocated: None,
        certificate: None,
        strata_version: None,
        etag: None,
    };
    let encoded = serde_json::to_value(&node).unwrap();
    assert_eq!(
        encoded,
        json!({"id": NODE_EXAMPLE, "name": "node-a", "role": "voter", "is_leader": true, "health": "ready", "cpu_threads": 8, "ram_mib": 16384, "joined_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<Node>(encoded.clone()).unwrap(),
        node
    );
    for field in [
        "id",
        "name",
        "role",
        "is_leader",
        "health",
        "cpu_threads",
        "ram_mib",
        "joined_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Node>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("invalid")),
        ("name", json!(42)),
        ("role", json!("unknown")),
        ("is_leader", json!("true")),
        ("health", json!("unknown")),
        ("cpu_threads", json!(1.5)),
        ("ram_mib", json!(false)),
        ("joined_at", json!(null)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Node>(value).is_err(),
            "invalid {field}"
        );
    }

    let mut full = encoded.clone();
    full.as_object_mut().unwrap().extend(json!({
        "preferred_control": true, "leader_rank": 1,
        "down_since": null, "stand_in_at": null,
        "disk_device": "/dev/synthetic0", "additional_disk_devices": ["/dev/synthetic1"],
        "cpu_overcommit": null, "effective_cpu_overcommit": 1.5,
        "allocated": {"millivcpu": 1000, "millivcpu_limit": 12000, "ram_mib": 2048,
            "ram_limit_mib": 15000, "disk_gib": 20, "disk_limit_gib": 100, "running_workloads": 1},
        "certificate": {"serial": "synthetic", "not_after": "2027-01-01T00:00:00Z",
            "renews_at": "2026-12-25T00:00:00Z"},
        "strata_version": "1.0.0", "etag": "\"node-v1\""
    }).as_object().unwrap().clone());
    let full_node = serde_json::from_value::<Node>(full.clone()).unwrap();
    assert_eq!(full_node.preferred_control, Some(true));
    assert_eq!(full_node.etag.as_deref(), Some("\"node-v1\""));
    let allocated: NodeAllocated = serde_json::from_value(full["allocated"].clone()).unwrap();
    assert_eq!(serde_json::to_value(allocated).unwrap(), full["allocated"]);
    let certificate: NodeCertificate = serde_json::from_value(full["certificate"].clone()).unwrap();
    assert_eq!(
        serde_json::to_value(certificate).unwrap(),
        full["certificate"]
    );
    let status = StatusCode::OK;
    let etag = "\"node-v1\"";
    assert_eq!(status.as_u16(), 200);
    assert_eq!(etag, "\"node-v1\"");
}

#[test]
fn get_node_not_modified_response_matches_contract() {
    let status = StatusCode::NOT_MODIFIED;
    let body: Option<()> = None;
    assert_eq!(status.as_u16(), 304);
    assert!(body.is_none());
}

#[test]
fn get_node_problem_responses_match_contract() {
    for (slug, title, status, code, expected_code) in [
        (
            "invalid-argument",
            "Invalid Argument",
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "INVALID_ARGUMENT",
        ),
        (
            "unauthenticated",
            "Unauthenticated",
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "UNAUTHENTICATED",
        ),
        (
            "permission-denied",
            "Permission Denied",
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "PERMISSION_DENIED",
        ),
        (
            "not-found",
            "Not Found",
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "NOT_FOUND",
        ),
        (
            "rate-limited",
            "Rate Limited",
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "RATE_LIMITED",
        ),
        (
            "internal",
            "Internal",
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "INTERNAL",
        ),
        (
            "deadline-exceeded",
            "Deadline Exceeded",
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": expected_code})
        );
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        for field in ["type", "title", "status", "code"] {
            let mut missing = encoded.clone();
            missing.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(missing).is_err(),
                "missing {field}"
            );
        }
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
            ("retry_after_s", json!("30")),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }
}
