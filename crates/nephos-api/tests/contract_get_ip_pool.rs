//! Verify getIpPool request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const POOL_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"ip-pool-v1\"";

// The operation is admin-only, with no body and an optional If-None-Match.
struct GetIpPoolRequest {
    method: Method,
    path: GetIpPoolPath,
    headers: GetIpPoolHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetIpPoolPath {
    #[serde(deserialize_with = "uuid_string")]
    ip_pool: String,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("ip_pool must be a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetIpPoolHeaders {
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
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolBinding {
    node_id: String,
    interface: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminIpPool {
    id: String,
    name: String,
    subnet_cidr: String,
    range_start: String,
    range_end: String,
    is_default: bool,
    nodes: Vec<Ref>,
    bindings: Vec<PoolBinding>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    in_use: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn pool() -> AdminIpPool {
    AdminIpPool {
        id: POOL_ID.into(),
        name: "synthetic-pool".into(),
        subnet_cidr: "192.0.2.0/24".into(),
        range_start: "192.0.2.10".into(),
        range_end: "192.0.2.20".into(),
        is_default: true,
        nodes: vec![Ref {
            id: NODE_ID.into(),
            name: "synthetic-node".into(),
        }],
        bindings: vec![PoolBinding {
            node_id: NODE_ID.into(),
            interface: "eth0".into(),
        }],
        in_use: Some(2),
        size: Some(11),
        created_at: Some("2026-12-19T08:22:00Z".into()),
        etag: Some(TAG.into()),
    }
}

#[test]
fn request_matches_contract() {
    let request = GetIpPoolRequest {
        method: Method::GET,
        path: GetIpPoolPath {
            ip_pool: POOL_ID.into(),
        },
        headers: GetIpPoolHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!("/api/v1/admin/ip-pools/{}", request.path.ip_pool),
        format!("/api/v1/admin/ip-pools/{POOL_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"ip_pool": POOL_ID}));
    assert_eq!(
        serde_json::from_value::<GetIpPoolPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetIpPoolHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetIpPoolHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    assert!(serde_json::from_value::<GetIpPoolPath>(json!({})).is_err());
    for invalid in [
        json!(""),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!(42),
        json!(null),
    ] {
        assert!(serde_json::from_value::<GetIpPoolPath>(json!({"ip_pool": invalid})).is_err());
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false)] {
        assert!(
            serde_json::from_value::<GetIpPoolHeaders>(json!({"If-None-Match": invalid})).is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = pool();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": POOL_ID, "name": "synthetic-pool", "subnet_cidr": "192.0.2.0/24",
            "range_start": "192.0.2.10", "range_end": "192.0.2.20", "is_default": true,
            "nodes": [{"id": NODE_ID, "name": "synthetic-node"}],
            "bindings": [{"node_id": NODE_ID, "interface": "eth0"}],
            "in_use": 2, "size": 11, "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminIpPool>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    // The response header carries the strong tag; etag is also a read-only body property.
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in [
        "id",
        "name",
        "subnet_cidr",
        "range_start",
        "range_end",
        "is_default",
        "nodes",
        "bindings",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["in_use", "size", "created_at", "etag"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<AdminIpPool>(null).is_err(),
            "null {field}"
        );
    }
    for (collection, fields) in [
        ("nodes", ["id", "name"]),
        ("bindings", ["node_id", "interface"]),
    ] {
        for field in fields {
            let mut missing = encoded.clone();
            missing[collection][0]
                .as_object_mut()
                .unwrap()
                .remove(field);
            assert!(
                serde_json::from_value::<AdminIpPool>(missing).is_err(),
                "missing {collection}.{field}"
            );
        }
    }
    // bindings has minItems: 1 and interfaces must contain a non-whitespace character.
    assert!(!fixture.bindings.is_empty());
    assert!(
        fixture
            .bindings
            .iter()
            .all(|binding| binding.interface.chars().any(|c| !c.is_whitespace()))
    );
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetIpPoolHeaders {
        if_none_match: Some(TAG.into()),
    };
    let response_status = StatusCode::NOT_MODIFIED;
    let response_body: Option<()> = None;
    assert_eq!(request.if_none_match.as_deref(), Some(TAG));
    assert_eq!(response_status.as_u16(), 304);
    assert!(response_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/bad-request",
        "Bad Request",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "Invalid IP pool ID".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid IP pool ID"}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated","title":"Unauthenticated","status":401,"code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied","title":"Permission Denied","status":403,"code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found","title":"Not Found","status":404,"code":"NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited","title":"Rate Limited","status":429,"code":"RATE_LIMITED","retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal","title":"Internal","status":500,"code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded","title":"Deadline Exceeded","status":504,"code":"DEADLINE_EXCEEDED"}),
        ),
    ] {
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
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
    }
}
