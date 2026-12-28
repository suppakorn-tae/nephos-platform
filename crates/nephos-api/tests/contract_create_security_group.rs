//! Verify createSecurityGroup request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const GROUP: &str = "00000000-0000-7000-8000-000000000002";
const VPC: &str = "00000000-0000-7000-8000-000000000003";
const RULE: &str = "00000000-0000-7000-8000-000000000004";
const PRESET: &str = "00000000-0000-7000-8000-000000000005";

// This POST is a member-level write within a project.
struct CreateRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: GroupCreate,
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

fn name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !(1..=63).contains(&value.chars().count()) {
        return Err(D::Error::custom("name must contain 1 to 63 characters"));
    }
    Ok(Some(value))
}

fn preset_ids<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Vec<String>>, D::Error> {
    #[derive(Deserialize)]
    struct Id(#[serde(deserialize_with = "uuid")] String);
    Vec::<Id>::deserialize(deserializer).map(|ids| Some(ids.into_iter().map(|id| id.0).collect()))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GroupCreate {
    #[serde(deserialize_with = "uuid")]
    vpc_id: String,
    #[serde(
        default,
        deserialize_with = "name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<String>,
    #[serde(
        default,
        deserialize_with = "preset_ids",
        skip_serializing_if = "Option::is_none"
    )]
    from_preset_ids: Option<Vec<String>>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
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
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn port<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("port must be at least 1"));
    }
    Ok(value)
}

fn nullable_port<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Option<u16>>, D::Error> {
    #[derive(Deserialize)]
    struct Port(#[serde(deserialize_with = "port")] u16);
    Option::<Port>::deserialize(deserializer).map(|value| Some(value.map(|p| p.0)))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Ingress,
    Egress,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Any,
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
struct Rule {
    #[serde(deserialize_with = "uuid")]
    id: String,
    direction: Direction,
    protocol: Protocol,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_from: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_to: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    remote_cidr: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    remote_group: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityGroup {
    #[serde(deserialize_with = "uuid")]
    id: String,
    vpc: Ref,
    name: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    is_default: bool,
    rules: Vec<Rule>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    used_by: Option<Vec<Ref>>,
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
    let body = json!({"vpc_id":VPC,"name":"fixture group","description":"fixture description","from_preset_ids":[PRESET]});
    let request = CreateRequest {
        method: Method::POST,
        path: format!("/api/v1/projects/{}/security-groups", path.project),
        content_type: "application/json",
        headers: serde_json::from_value(json!({"Idempotency-Key":"fixture-key"})).unwrap(),
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/security-groups")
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
fn optional_body_members_and_open_properties() {
    for body in [
        json!({"vpc_id":VPC}),
        json!({"vpc_id":VPC,"name":"é".repeat(63),"description":"x".repeat(1024),"from_preset_ids":[],"extra":true}),
    ] {
        let decoded: GroupCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn invalid_body_members_are_rejected() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!({"vpc_id":null}),
        json!({"vpc_id":42}),
        json!({"vpc_id":"bad"}),
        json!({"vpc_id":VPC,"name":""}),
        json!({"vpc_id":VPC,"name":"a".repeat(64)}),
        json!({"vpc_id":VPC,"name":null}),
        json!({"vpc_id":VPC,"name":42}),
        json!({"vpc_id":VPC,"description":null}),
        json!({"vpc_id":VPC,"description":false}),
        json!({"vpc_id":VPC,"from_preset_ids":null}),
        json!({"vpc_id":VPC,"from_preset_ids":"bad"}),
        json!({"vpc_id":VPC,"from_preset_ids":["bad"]}),
        json!({"vpc_id":VPC,"from_preset_ids":[42]}),
    ] {
        assert!(
            serde_json::from_value::<GroupCreate>(body.clone()).is_err(),
            "{body}"
        );
    }
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id":GROUP,"vpc":{"id":VPC,"name":"fixture-vpc"},"name":"fixture-group","description":null,"is_default":false,"rules":[{"id":RULE,"direction":"ingress","protocol":"tcp","port_from":443,"port_to":443,"remote_cidr":"192.0.2.0/24","remote_group":null,"description":"fixture rule"}],"used_by":[],"created_at":"2026-12-19T08:22:00Z","etag":"\"group-v1\""});
    let group: SecurityGroup = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location":format!("/api/v1/projects/{PROJECT}/security-groups/{GROUP}"),"ETag":"\"group-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, group.etag);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert_eq!(serde_json::to_value(group).unwrap(), body);
    assert!(serde_json::from_value::<CreatedHeaders>(json!({})).is_ok());
    for field in ["id", "vpc", "name", "is_default", "rules", "created_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_err(),
            "missing {field}"
        );
    }
    let minimal = json!({"id":GROUP,"vpc":{"id":VPC,"name":"fixture-vpc"},"name":"fixture-group","is_default":false,"rules":[],"created_at":"2026-12-19T08:22:00Z"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<SecurityGroup>(minimal.clone()).unwrap())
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
        field: Some("/name".into()),
        code: ErrorCode::InvalidArgument,
        message: "Name must contain 1 to 63 characters.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT","violations":[{"field":"/name","code":"INVALID_ARGUMENT","message":"Name must contain 1 to 63 characters."}]}),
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
