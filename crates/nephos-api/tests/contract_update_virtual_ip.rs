//! Verify updateVirtualIp request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VIP_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const WORKLOAD_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";
const IF_MATCH: &str = "\"vip-v1\"";
const CURRENT_ETAG: &str = "\"vip-v2\"";

// The member-role PATCH has two required UUID path parameters and optional If-Match.
struct UpdateVirtualIpRequest {
    method: Method,
    path: UpdateVirtualIpPath,
    headers: UpdateHeaders,
    content_type: &'static str,
    body: VirtualIpUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateVirtualIpPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vip: String,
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
struct UpdateHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn optional_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 63 {
        return Err(D::Error::custom("name must have at most 63 characters"));
    }
    Ok(Some(value))
}

fn optional_workload_ids<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Vec<String>>, D::Error> {
    #[derive(Deserialize)]
    struct Id(#[serde(deserialize_with = "uuid_string")] String);
    Vec::<Id>::deserialize(deserializer).map(|ids| Some(ids.into_iter().map(|id| id.0).collect()))
}

// No required properties or additionalProperties restriction are declared.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VirtualIpUpdate {
    #[serde(
        default,
        deserialize_with = "optional_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_workload_ids",
        skip_serializing_if = "Option::is_none"
    )]
    allowed_workload_ids: Option<Vec<String>>,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum VirtualIpState {
    Held,
    Unheld,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VirtualIp {
    id: String,
    subnet: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vpc: Option<Ref>,
    name: String,
    address: String,
    allowed: Vec<Ref>,
    #[serde(
        default,
        deserialize_with = "present_nullable",
        skip_serializing_if = "Option::is_none"
    )]
    holder: Option<Option<Ref>>,
    state: VirtualIpState,
    #[serde(
        default,
        deserialize_with = "present_nullable",
        skip_serializing_if = "Option::is_none"
    )]
    holder_reported_at: Option<Option<String>>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn present_nullable<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(deserializer).map(Some)
}

#[test]
fn request_matches_contract() {
    for body in [
        json!({}),
        json!({"name": "", "allowed_workload_ids": []}),
        json!({"name": "updated-vip", "allowed_workload_ids": [WORKLOAD_ID]}),
    ] {
        let request = UpdateVirtualIpRequest {
            method: Method::PATCH,
            path: serde_json::from_value(json!({"project": PROJECT_ID, "vip": VIP_ID})).unwrap(),
            headers: serde_json::from_value(json!({"If-Match": IF_MATCH})).unwrap(),
            content_type: "application/merge-patch+json",
            body: serde_json::from_value(body.clone()).unwrap(),
        };
        assert_eq!(request.method, Method::PATCH);
        assert_eq!(
            format!(
                "/api/v1/projects/{}/virtual-ips/{}",
                request.path.project, request.path.vip
            ),
            format!("/api/v1/projects/{PROJECT_ID}/virtual-ips/{VIP_ID}")
        );
        assert_eq!(
            serde_json::to_value(request.path).unwrap(),
            json!({"project": PROJECT_ID, "vip": VIP_ID})
        );
        assert_eq!(
            serde_json::to_value(request.headers).unwrap(),
            json!({"If-Match": IF_MATCH})
        );
        assert_eq!(request.content_type, "application/merge-patch+json");
        assert_eq!(serde_json::to_value(request.body).unwrap(), body);
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<UpdateHeaders>(json!({})).unwrap()).unwrap(),
        json!({})
    );
}

#[test]
fn invalid_parameters_are_rejected() {
    for field in ["project", "vip"] {
        let mut missing = json!({"project": PROJECT_ID, "vip": VIP_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<UpdateVirtualIpPath>(missing).is_err());
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT_ID, "vip": VIP_ID});
            path[field] = invalid;
            assert!(serde_json::from_value::<UpdateVirtualIpPath>(path).is_err());
        }
    }
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<UpdateHeaders>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn invalid_patch_bodies_are_rejected() {
    for invalid in [json!(null), json!([]), json!("patch"), json!(42)] {
        assert!(serde_json::from_value::<VirtualIpUpdate>(invalid).is_err());
    }
    for invalid in [
        json!(null),
        json!(42),
        json!(false),
        json!([]),
        json!({}),
        json!("a".repeat(64)),
    ] {
        assert!(serde_json::from_value::<VirtualIpUpdate>(json!({"name": invalid})).is_err());
    }
    for invalid in [
        json!(null),
        json!(42),
        json!("not-an-array"),
        json!(["not-a-uuid"]),
        json!([42]),
        json!([null]),
    ] {
        assert!(
            serde_json::from_value::<VirtualIpUpdate>(json!({"allowed_workload_ids": invalid}))
                .is_err()
        );
    }
    assert!(serde_json::from_value::<VirtualIpUpdate>(json!({"name": "é".repeat(63)})).is_ok());
}

#[test]
fn additional_patch_members_are_open() {
    let body = json!({"id": VIP_ID, "created_at": "not-a-date", "address": "malformed", "protocol": false, "unknown": true});
    let patch: VirtualIpUpdate = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(patch).unwrap(), body);
}

#[test]
fn success_response_matches_contract() {
    let value = json!({"id": VIP_ID, "subnet": {"id": PROJECT_ID, "name": "subnet"}, "vpc": {"id": PROJECT_ID, "name": "vpc"}, "name": "updated-vip", "address": "192.0.2.10", "allowed": [{"id": WORKLOAD_ID, "name": "workload"}], "holder": null, "state": "unheld", "holder_reported_at": null, "created_at": "2026-12-19T08:22:00Z", "etag": CURRENT_ETAG});
    let fixture: VirtualIp = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(serde_json::to_value(fixture).unwrap(), value);
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        axum::http::HeaderValue::from_str(CURRENT_ETAG).unwrap(),
        CURRENT_ETAG
    );
    for field in [
        "id",
        "subnet",
        "name",
        "address",
        "allowed",
        "state",
        "created_at",
    ] {
        let mut missing = value.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["vpc", "holder", "holder_reported_at", "etag"] {
        let mut missing = value.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_ok(),
            "optional {field}"
        );
    }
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
    let message = "Name must have at most 63 characters.";
    fixture.violations = Some(vec![Violation {
        field: Some("/name".into()),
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
            "violations": [{"field": "/name", "code": "INVALID_ARGUMENT", "message": message}]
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
            ErrorCode::AlreadyExists,
            "already-exists",
            "Already Exists",
            "ALREADY_EXISTS",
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
