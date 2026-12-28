//! Verify assignPublicIp request and response fixtures against the API contract.

use axum::http::{HeaderValue, Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const PUBLIC_IP: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const WORKLOAD: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";
const ETAG: &str = "\"public-ip-v1\"";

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

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AssignPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    public_ip: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Headers {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AssignRequest {
    #[serde(deserialize_with = "uuid_string")]
    workload_id: String,
    // AssignRequest leaves additional properties open.
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PublicIp {
    id: String,
    address: String,
    pool: Ref,
    project_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    attached_to: Option<Ref>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    private_ip: Option<String>,
    allocated_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    // POST requires member role; the workload must be on a pool node.
    let method = Method::POST;
    let content_type = HeaderValue::from_static("application/json");
    let path: AssignPath =
        serde_json::from_value(json!({"project": PROJECT, "public_ip": PUBLIC_IP})).unwrap();
    let headers: Headers = serde_json::from_value(json!({"If-Match": ETAG})).unwrap();
    let body: AssignRequest = serde_json::from_value(json!({"workload_id": WORKLOAD})).unwrap();
    assert_eq!(method, Method::POST);
    assert_eq!(content_type, "application/json");
    assert_eq!(
        format!(
            "/api/v1/projects/{}/public-ips/{}/assign",
            path.project, path.public_ip
        ),
        format!("/api/v1/projects/{PROJECT}/public-ips/{PUBLIC_IP}/assign")
    );
    assert_eq!(
        serde_json::to_value(path).unwrap(),
        json!({"project": PROJECT, "public_ip": PUBLIC_IP})
    );
    assert_eq!(
        serde_json::to_value(headers).unwrap(),
        json!({"If-Match": ETAG})
    );
    assert_eq!(
        serde_json::to_value(body).unwrap(),
        json!({"workload_id": WORKLOAD})
    );
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<Headers>(json!({})).unwrap()).unwrap(),
        json!({})
    );
}

#[test]
fn invalid_parameters_are_rejected() {
    for field in ["project", "public_ip"] {
        let mut missing = json!({"project": PROJECT, "public_ip": PUBLIC_IP});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<AssignPath>(missing).is_err());
        for invalid in [json!("bad-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT, "public_ip": PUBLIC_IP});
            path[field] = invalid;
            assert!(serde_json::from_value::<AssignPath>(path).is_err());
        }
    }
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<Headers>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn invalid_bodies_are_rejected() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!(42),
        json!({"workload_id": null}),
        json!({"workload_id": 42}),
        json!({"workload_id": {"id": WORKLOAD}}),
        json!({"workload_id": "not-a-uuid"}),
    ] {
        assert!(serde_json::from_value::<AssignRequest>(body).is_err());
    }
}

#[test]
fn additional_request_members_are_open() {
    let body = json!({"workload_id": WORKLOAD, "unexpected": true});
    let request: AssignRequest = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(request).unwrap(), body);
}

#[test]
fn success_response_matches_contract() {
    let value = json!({"id": PUBLIC_IP, "address": "192.0.2.10", "pool": {"id": PROJECT, "name": "synthetic-pool"}, "project_id": PROJECT, "attached_to": {"id": WORKLOAD, "name": "synthetic-workload"}, "private_ip": "10.0.0.10", "allocated_at": "2026-12-19T08:22:00Z", "etag": ETAG});
    let response: PublicIp = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(serde_json::to_value(response).unwrap(), value);
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(HeaderValue::from_str(ETAG).unwrap(), ETAG);
    for field in ["id", "address", "pool", "project_id", "allocated_at"] {
        let mut missing = value.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PublicIp>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["attached_to", "private_ip", "etag"] {
        let mut missing = value.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PublicIp>(missing).is_ok(),
            "optional {field}"
        );
    }
    for field in ["attached_to", "private_ip"] {
        let mut nullable = value.clone();
        nullable[field] = json!(null);
        assert!(serde_json::from_value::<PublicIp>(nullable).is_ok());
    }
    let mut null_etag = value.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<PublicIp>(null_etag).is_err());
    for field in ["id", "name"] {
        let mut missing = value.clone();
        missing["pool"].as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<PublicIp>(missing).is_err());
        let mut missing = value.clone();
        missing["attached_to"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(serde_json::from_value::<PublicIp>(missing).is_err());
    }
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_problem_includes_violations() {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    problem.violations = Some(vec![Violation {
        field: Some("/workload_id".into()),
        code: ErrorCode::InvalidArgument,
        message: "A workload UUID is required.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        problem,
        json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/workload_id", "code": "INVALID_ARGUMENT", "message": "A workload UUID is required."}]}),
    );
}

#[test]
fn stale_if_match_problem_matches_contract() {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/precondition-failed",
        "Precondition Failed",
        StatusCode::PRECONDITION_FAILED,
        ErrorCode::PreconditionFailed,
    );
    problem.detail = Some("If-Match does not match the current ETag.".into());
    assert_problem(
        problem,
        json!({"type": "https://nephos.dev/problems/precondition-failed", "title": "Precondition Failed", "status": 412, "code": "PRECONDITION_FAILED", "detail": "If-Match does not match the current ETag."}),
    );
}

#[test]
fn rate_limited_problem_includes_retry_delay() {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    problem.retry_after_s = Some(30);
    assert_problem(
        problem,
        json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
    );
}

#[test]
fn workload_outside_pool_nodes_is_refused() {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/failed-precondition",
        "Failed Precondition",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::FailedPrecondition,
    );
    problem.detail = Some("The workload is not on a pool node.".into());
    assert_problem(
        problem,
        json!({
            "type": "https://nephos.dev/problems/failed-precondition",
            "title": "Failed Precondition", "status": 422, "code": "FAILED_PRECONDITION",
            "detail": "The workload is not on a pool node."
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
            ErrorCode::ResourceInUse,
            "conflict",
            "Conflict",
            "RESOURCE_IN_USE",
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
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text}),
        );
    }
}
