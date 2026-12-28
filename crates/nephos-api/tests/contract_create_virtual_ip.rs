//! Verify createVirtualIp request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};
use std::net::Ipv4Addr;

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const SUBNET: &str = "00000000-0000-7000-8000-000000000002";
const VIP: &str = "00000000-0000-7000-8000-000000000003";
const WORKLOAD: &str = "00000000-0000-7000-8000-000000000004";

// A member-level POST to a project, with an optional idempotency key.
struct CreateRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: VirtualIpCreate,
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

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 63 {
        return Err(D::Error::custom("name exceeds 63 characters"));
    }
    Ok(value)
}

fn ipv4<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    value.parse::<Ipv4Addr>().map_err(D::Error::custom)?;
    Ok(value)
}

fn optional_ipv4<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    ipv4(deserializer).map(Some)
}

fn workload_ids<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Vec<String>>, D::Error> {
    #[derive(Deserialize)]
    struct Id(#[serde(deserialize_with = "uuid")] String);
    Vec::<Id>::deserialize(deserializer).map(|ids| Some(ids.into_iter().map(|id| id.0).collect()))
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VirtualIpCreate {
    #[serde(deserialize_with = "uuid")]
    subnet_id: String,
    #[serde(deserialize_with = "name")]
    name: String,
    #[serde(
        default,
        deserialize_with = "optional_ipv4",
        skip_serializing_if = "Option::is_none"
    )]
    address: Option<String>,
    #[serde(
        default,
        deserialize_with = "workload_ids",
        skip_serializing_if = "Option::is_none"
    )]
    allowed_workload_ids: Option<Vec<String>>,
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
#[serde(rename_all = "lowercase")]
enum State {
    Held,
    Unheld,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VirtualIp {
    #[serde(deserialize_with = "uuid")]
    id: String,
    subnet: Ref,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    vpc: Option<Ref>,
    name: String,
    #[serde(deserialize_with = "ipv4")]
    address: String,
    allowed: Vec<Ref>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    holder: Option<Option<Ref>>,
    state: State,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    holder_reported_at: Option<Option<String>>,
    created_at: String,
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
    let path: Path = serde_json::from_value(json!({"project":PROJECT})).unwrap();
    let body = json!({"subnet_id":SUBNET,"name":"fixture-vip","address":"192.0.2.10","allowed_workload_ids":[WORKLOAD]});
    let request = CreateRequest {
        method: Method::POST,
        path: format!("/api/v1/projects/{}/virtual-ips", path.project),
        content_type: "application/json",
        headers: serde_json::from_value(json!({"Idempotency-Key":"fixture-key"})).unwrap(),
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/virtual-ips")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key":"fixture-key"})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_and_header_constraints() {
    for value in [
        json!({}),
        json!({"project":null}),
        json!({"project":42}),
        json!({"project":"bad"}),
    ] {
        assert!(serde_json::from_value::<Path>(value).is_err());
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<RequestHeaders>(json!({})).unwrap()).unwrap(),
        json!({})
    );
    for value in [json!(""), json!("é".repeat(255))] {
        assert!(serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key":value})).is_ok());
    }
    for value in [json!(null), json!(42), json!("é".repeat(256))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key":value})).is_err()
        );
    }
}

#[test]
fn optional_members_and_open_properties() {
    for body in [
        json!({"subnet_id":SUBNET,"name":""}),
        json!({"subnet_id":SUBNET,"name":"é".repeat(63),"allowed_workload_ids":[],"extra":true}),
    ] {
        let decoded: VirtualIpCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn invalid_body_members_are_rejected() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!({"name":"vip"}),
        json!({"subnet_id":SUBNET}),
        json!({"subnet_id":null,"name":"vip"}),
        json!({"subnet_id":42,"name":"vip"}),
        json!({"subnet_id":"bad","name":"vip"}),
        json!({"subnet_id":SUBNET,"name":null}),
        json!({"subnet_id":SUBNET,"name":42}),
        json!({"subnet_id":SUBNET,"name":"a".repeat(64)}),
        json!({"subnet_id":SUBNET,"name":"vip","address":null}),
        json!({"subnet_id":SUBNET,"name":"vip","address":42}),
        json!({"subnet_id":SUBNET,"name":"vip","address":"192.0.2.999"}),
        json!({"subnet_id":SUBNET,"name":"vip","allowed_workload_ids":null}),
        json!({"subnet_id":SUBNET,"name":"vip","allowed_workload_ids":"bad"}),
        json!({"subnet_id":SUBNET,"name":"vip","allowed_workload_ids":["bad"]}),
        json!({"subnet_id":SUBNET,"name":"vip","allowed_workload_ids":[42]}),
    ] {
        assert!(
            serde_json::from_value::<VirtualIpCreate>(body.clone()).is_err(),
            "{body}"
        );
    }
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id":VIP,"subnet":{"id":SUBNET,"name":"fixture-subnet"},"vpc":{"id":PROJECT,"name":"fixture-vpc"},"name":"fixture-vip","address":"192.0.2.10","allowed":[{"id":WORKLOAD,"name":"fixture-workload"}],"holder":null,"state":"unheld","holder_reported_at":null,"created_at":"2026-12-19T08:22:00Z","etag":"\"vip-v1\""});
    let vip: VirtualIp = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location":format!("/api/v1/projects/{PROJECT}/virtual-ips/{VIP}"),"ETag":"\"vip-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, vip.etag);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert_eq!(serde_json::to_value(vip).unwrap(), body);
    assert!(serde_json::from_value::<CreatedHeaders>(json!({})).is_ok());
    for field in [
        "id",
        "subnet",
        "name",
        "address",
        "allowed",
        "state",
        "created_at",
    ] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_err(),
            "missing {field}"
        );
    }
    let minimal = json!({"id":VIP,"subnet":{"id":SUBNET,"name":"fixture-subnet"},"name":"fixture-vip","address":"192.0.2.10","allowed":[],"state":"held","created_at":"2026-12-19T08:22:00Z"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<VirtualIp>(minimal.clone()).unwrap())
            .unwrap(),
        minimal
    );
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
        field: Some("/address".into()),
        code: ErrorCode::InvalidArgument,
        message: "Address must be IPv4.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT","violations":[{"field":"/address","code":"INVALID_ARGUMENT","message":"Address must be IPv4."}]}),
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
        let mut expected =
            json!({"type":problem_type,"title":title,"status":status.as_u16(),"code":code_text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
