//! Verify updateIpPool request and response fixtures against the API contract.

use std::net::Ipv4Addr;

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const POOL_ID: &str = "00000000-0000-7000-8000-000000000001";
const NODE_ID: &str = "00000000-0000-7000-8000-000000000002";
const IF_MATCH: &str = "\"pool-v1\"";
const CURRENT_ETAG: &str = "\"pool-v2\"";

// PATCH is admin-only. The body and UUID path parameter are required.
struct UpdateIpPoolRequest {
    method: Method,
    path: String,
    headers: UpdateHeaders,
    content_type: &'static str,
    body: IpPoolUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct IpPoolPath {
    ip_pool: Uuid,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "String")]
struct Uuid(String);

impl TryFrom<String> for Uuid {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        let groups: Vec<_> = value.split('-').collect();
        if groups.len() == 5
            && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            Ok(Self(value))
        } else {
            Err("expected a UUID string")
        }
    }
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct IpPoolUpdate {
    #[serde(
        default,
        deserialize_with = "optional_pool_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    range_start: Option<Ipv4Addr>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    range_end: Option<Ipv4Addr>,
    #[serde(
        default,
        deserialize_with = "optional_bindings",
        skip_serializing_if = "Option::is_none"
    )]
    bindings: Option<Vec<PoolBinding>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_default: Option<bool>,
    // IpPoolUpdate leaves additional properties open.
    #[serde(flatten)]
    additional: Map<String, Value>,
}

fn optional_pool_name<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut bytes = value.bytes();
    if value.len() > 63
        || !bytes.next().is_some_and(|byte| byte.is_ascii_lowercase())
        || !bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    {
        return Err(D::Error::custom("invalid pool name"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolBinding {
    node_id: Uuid,
    #[serde(deserialize_with = "nonblank_interface")]
    interface: String,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

fn nonblank_interface<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.trim().is_empty() {
        return Err(D::Error::custom("expected a nonblank interface name"));
    }
    Ok(value)
}

fn serving_bindings<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<PoolBinding>, D::Error> {
    let value = Vec::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("expected at least one serving interface"));
    }
    Ok(value)
}

fn optional_bindings<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Vec<PoolBinding>>, D::Error> {
    serving_bindings(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminIpPool {
    id: Uuid,
    name: String,
    subnet_cidr: String,
    range_start: Ipv4Addr,
    range_end: Ipv4Addr,
    is_default: bool,
    nodes: Vec<Ref>,
    #[serde(deserialize_with = "serving_bindings")]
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

#[test]
fn request_matches_contract() {
    let path: IpPoolPath = serde_json::from_value(json!({"ip_pool": POOL_ID})).unwrap();
    let body = json!({
        "name": "fixture-pool",
        "range_start": "192.0.2.10",
        "range_end": "192.0.2.19",
        "bindings": [{"node_id": NODE_ID, "interface": "fixture0"}],
        "is_default": true
    });
    let request = UpdateIpPoolRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/ip-pools/{}", path.ip_pool.0),
        headers: serde_json::from_value(json!({"If-Match": IF_MATCH})).unwrap(),
        content_type: "application/merge-patch+json",
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(
        request.path,
        "/api/v1/admin/ip-pools/00000000-0000-7000-8000-000000000001"
    );
    assert_eq!(
        serde_json::to_value(path).unwrap(),
        json!({"ip_pool": POOL_ID})
    );
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"If-Match": IF_MATCH})
    );
    assert_eq!(request.content_type, "application/merge-patch+json");
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_requires_a_pool_uuid() {
    assert!(serde_json::from_value::<IpPoolPath>(json!({})).is_err());
    for invalid in [json!(null), json!(42), json!("not-a-uuid")] {
        assert!(serde_json::from_value::<IpPoolPath>(json!({"ip_pool": invalid})).is_err());
    }
}

#[test]
fn if_match_is_an_optional_string() {
    let headers: UpdateHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<UpdateHeaders>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn merge_patch_preserves_empty_and_single_member_bodies() {
    for body in [json!({}), json!({"is_default": false})] {
        let patch: IpPoolUpdate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(patch).unwrap(), body);
    }
}

#[test]
fn merge_patch_members_cannot_be_cleared() {
    for field in ["name", "range_start", "range_end", "bindings", "is_default"] {
        let body = json!({field: null});
        assert!(
            serde_json::from_value::<IpPoolUpdate>(body).is_err(),
            "null {field}"
        );
    }
}

#[test]
fn merge_patch_rejects_invalid_types_and_values() {
    for body in [
        json!(null),
        json!([]),
        json!(true),
        json!("patch"),
        json!({"name": 42}),
        json!({"name": "Invalid name"}),
        json!({"range_start": 42}),
        json!({"range_end": false}),
        json!({"range_start": "192.0.2.256"}),
        json!({"range_end": "2001:db8::1"}),
        json!({"bindings": {"node_id": NODE_ID, "interface": "fixture0"}}),
        json!({"is_default": "true"}),
    ] {
        assert!(
            serde_json::from_value::<IpPoolUpdate>(body.clone()).is_err(),
            "invalid patch {body}"
        );
    }
}

#[test]
fn merge_patch_requires_valid_serving_bindings_when_present() {
    for bindings in [
        json!([]),
        json!([[NODE_ID, "fixture0"]]),
        json!([{"interface": "fixture0"}]),
        json!([{"node_id": NODE_ID}]),
        json!([{"node_id": "not-a-uuid", "interface": "fixture0"}]),
        json!([{"node_id": NODE_ID, "interface": " \t "}]),
    ] {
        assert!(
            serde_json::from_value::<IpPoolUpdate>(json!({"bindings": bindings})).is_err(),
            "invalid bindings {bindings}"
        );
    }
}

#[test]
fn merge_patch_schema_allows_additional_members() {
    // These are undeclared by IpPoolUpdate, including subnet_cidr and the
    // response fields. The open schema gives them no update semantics.
    let additional = json!({
        "unexpected": true,
        "subnet_cidr": "not-a-cidr",
        "id": POOL_ID,
        "nodes": [],
        "created_at": "2026-12-19T08:22:00Z",
        "etag": CURRENT_ETAG,
        "in_use": 0,
        "size": 10
    });
    let patch: IpPoolUpdate = serde_json::from_value(additional.clone()).unwrap();
    assert_eq!(Value::Object(patch.additional.clone()), additional);
    assert_eq!(serde_json::to_value(patch).unwrap(), additional);
}

#[test]
fn success_response_matches_contract() {
    let body = json!({
        "id": POOL_ID,
        "name": "fixture-pool",
        "subnet_cidr": "192.0.2.0/24",
        "range_start": "192.0.2.10",
        "range_end": "192.0.2.19",
        "is_default": true,
        "nodes": [{"id": NODE_ID, "name": "fixture-node"}],
        "bindings": [{"node_id": NODE_ID, "interface": "fixture0"}],
        "in_use": 0,
        "size": 10,
        "created_at": "2026-12-19T08:22:00Z",
        "etag": CURRENT_ETAG
    });
    let pool: AdminIpPool = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        json!({"ETag": CURRENT_ETAG})["ETag"],
        pool.etag.as_deref().unwrap()
    );
    assert_eq!(serde_json::to_value(pool).unwrap(), body);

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
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(missing).is_err(),
            "missing {field}"
        );
    }

    let mut minimal = body;
    for field in ["in_use", "size", "created_at", "etag"] {
        minimal.as_object_mut().unwrap().remove(field);
    }
    let pool: AdminIpPool = serde_json::from_value(minimal.clone()).unwrap();
    assert_eq!(serde_json::to_value(pool).unwrap(), minimal);
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_problem_includes_violations() {
    let problem_type = "https://nephos.dev/problems/invalid-argument";
    let mut fixture = Problem::new(
        problem_type,
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    let message = "Expected an IPv4 address.";
    fixture.violations = Some(vec![Violation {
        field: Some("/range_start".into()),
        code: ErrorCode::InvalidArgument,
        message: message.into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT",
            "violations": [{"field": "/range_start", "code": "INVALID_ARGUMENT", "message": message}]
        }),
    );
}

#[test]
fn stale_if_match_problem_matches_contract() {
    let problem_type = "https://nephos.dev/problems/precondition-failed";
    let detail = format!("If-Match {IF_MATCH} does not match the current ETag {CURRENT_ETAG}.");
    let mut fixture = Problem::new(
        problem_type,
        "Precondition Failed",
        StatusCode::PRECONDITION_FAILED,
        ErrorCode::PreconditionFailed,
    );
    fixture.detail = Some(detail.clone());
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Precondition Failed", "status": 412,
            "code": "PRECONDITION_FAILED", "detail": detail
        }),
    );
}

#[test]
fn rate_limited_problem_includes_retry_delay() {
    let problem_type = "https://nephos.dev/problems/rate-limited";
    let mut fixture = Problem::new(
        problem_type,
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    fixture.retry_after_s = Some(30);
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30
        }),
    );
}

#[test]
fn other_problem_responses_match_contract() {
    for (status, code, slug, title, code_text) in [
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            StatusCode::CONFLICT,
            ErrorCode::RangeOverlap,
            "range-overlap",
            "Range Overlap",
            "RANGE_OVERLAP",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        assert_problem(
            Problem::new(&problem_type, title, status, code),
            json!({
                "type": problem_type, "title": title, "status": status.as_u16(), "code": code_text
            }),
        );
    }
}
