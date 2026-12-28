//! Verify allocatePublicIp request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};
use std::net::Ipv4Addr;

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const POOL: &str = "00000000-0000-7000-8000-000000000002";
const WORKLOAD: &str = "00000000-0000-7000-8000-000000000003";
const PUBLIC_IP: &str = "00000000-0000-7000-8000-000000000004";

// This POST is a member-level write within a project.
struct AllocateRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: PublicIpCreate,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID"));
    }
    Ok(value)
}

fn optional_uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    uuid(deserializer).map(Some)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    project: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RequestHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

// PublicIpCreate is open to additional properties; neither UUID is required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PublicIpCreate {
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    pool_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    workload_id: Option<String>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PublicIp {
    #[serde(deserialize_with = "uuid")]
    id: String,
    address: Ipv4Addr,
    pool: Ref,
    #[serde(deserialize_with = "uuid")]
    project_id: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    attached_to: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    private_ip: Option<Option<Ipv4Addr>>,
    allocated_at: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreatedHeaders {
    #[serde(
        rename = "Location",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    location: Option<String>,
    #[serde(
        rename = "ETag",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let path: Path = serde_json::from_value(json!({"project": PROJECT})).unwrap();
    let body = json!({"pool_id": POOL, "workload_id": WORKLOAD});
    let request = AllocateRequest {
        method: Method::POST,
        path: format!("/api/v1/projects/{}/public-ips", path.project),
        content_type: "application/json",
        headers: serde_json::from_value(json!({"Idempotency-Key": "fixture-key"})).unwrap(),
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(
        serde_json::to_value(path).unwrap(),
        json!({"project": PROJECT})
    );
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/public-ips")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key": "fixture-key"})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_and_header_constraints() {
    for invalid in [
        json!({}),
        json!({"project": null}),
        json!({"project": 42}),
        json!({"project": "bad"}),
    ] {
        assert!(serde_json::from_value::<Path>(invalid).is_err());
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<RequestHeaders>(json!({})).unwrap()).unwrap(),
        json!({})
    );
    for value in [json!(""), json!("é".repeat(255))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": value})).is_ok()
        );
    }
    for value in [json!(null), json!(42), json!("é".repeat(256))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": value})).is_err()
        );
    }
}

#[test]
fn body_optional_members_and_open_properties() {
    // Omitting pool_id selects the default pool; omitting workload_id leaves it unattached.
    for body in [
        json!({}),
        json!({"pool_id": POOL}),
        json!({"workload_id": WORKLOAD}),
        json!({"extra": true}),
    ] {
        let decoded: PublicIpCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn body_rejects_invalid_types_and_uuids() {
    for body in [json!(null), json!([]), json!("body")] {
        assert!(serde_json::from_value::<PublicIpCreate>(body).is_err());
    }
    for field in ["pool_id", "workload_id"] {
        for invalid in [json!(null), json!(42), json!(false), json!("bad")] {
            let mut body = json!({});
            body[field] = invalid;
            assert!(serde_json::from_value::<PublicIpCreate>(body).is_err());
        }
    }
    // A syntactically valid but unknown pool is a lookup failure, not a schema error.
    assert!(serde_json::from_value::<PublicIpCreate>(json!({"pool_id": POOL})).is_ok());
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id": PUBLIC_IP, "address": "192.0.2.10", "pool": {"id": POOL, "name": "fixture-pool"}, "project_id": PROJECT, "attached_to": {"id": WORKLOAD, "name": "fixture-workload"}, "private_ip": "192.0.2.11", "allocated_at": "2026-12-19T08:22:00Z", "etag": "\"ip-v1\""});
    let resource: PublicIp = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location": format!("/api/v1/projects/{PROJECT}/public-ips/{PUBLIC_IP}"), "ETag": "\"ip-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, resource.etag);
    assert_eq!(serde_json::to_value(resource).unwrap(), body);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    for field in ["id", "address", "pool", "project_id", "allocated_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PublicIp>(missing).is_err(),
            "missing {field}"
        );
    }
    for invalid in [
        json!({"id": POOL}),
        json!({"name": "pool"}),
        json!({"id": "bad", "name": "pool"}),
    ] {
        let mut value = body.clone();
        value["pool"] = invalid;
        assert!(serde_json::from_value::<PublicIp>(value).is_err());
    }
}

#[test]
fn response_optional_members_and_headers() {
    let minimal = json!({"id": PUBLIC_IP, "address": "192.0.2.10", "pool": {"id": POOL, "name": "fixture-pool"}, "project_id": PROJECT, "allocated_at": "2026-12-19T08:22:00Z"});
    let resource: PublicIp = serde_json::from_value(minimal.clone()).unwrap();
    assert_eq!(serde_json::to_value(resource).unwrap(), minimal);
    let mut nullable = minimal;
    nullable["attached_to"] = json!(null);
    nullable["private_ip"] = json!(null);
    let resource: PublicIp = serde_json::from_value(nullable.clone()).unwrap();
    assert_eq!(serde_json::to_value(resource).unwrap(), nullable);
    let headers: CreatedHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_includes_violations() {
    let mut fixture = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    fixture.violations = Some(vec![Violation {
        field: Some("/pool_id".into()),
        code: ErrorCode::InvalidArgument,
        message: "Expected a pool UUID.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/pool_id", "code": "INVALID_ARGUMENT", "message": "Expected a pool UUID."}]}),
    );
}

#[test]
fn unknown_pool_can_return_not_found() {
    let unknown_pool = "00000000-0000-7000-8000-000000000099";
    let request: PublicIpCreate = serde_json::from_value(json!({"pool_id": unknown_pool})).unwrap();
    assert_eq!(request.pool_id.as_deref(), Some(unknown_pool));
    let fixture = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    assert_problem(
        fixture,
        json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
    );
}

#[test]
fn declared_problem_responses_match_contract() {
    for (status, code, slug, title, code_text, retry) in [
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
            None,
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
            None,
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
            None,
        ),
        (
            StatusCode::CONFLICT,
            ErrorCode::AlreadyExists,
            "already-exists",
            "Already Exists",
            "ALREADY_EXISTS",
            None,
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
            None,
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::QuotaExceeded,
            "quota-exceeded",
            "Quota Exceeded",
            "QUOTA_EXCEEDED",
            None,
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
            Some(30),
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
            Some(15),
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
            None,
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
            None,
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&problem_type, title, status, code);
        fixture.retry_after_s = retry;
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
