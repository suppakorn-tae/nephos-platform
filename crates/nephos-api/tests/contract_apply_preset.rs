//! Verify applyPreset request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const GROUP: &str = "00000000-0000-7000-8000-000000000002";
const PRESET: &str = "00000000-0000-7000-8000-000000000003";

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

#[derive(Debug, Deserialize, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    group: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct Headers {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

// ApplyPresetRequest is open to additional properties and has no preset-name enum.
#[derive(Debug, Deserialize, Serialize)]
struct ApplyPresetRequest {
    #[serde(deserialize_with = "uuid")]
    preset_id: String,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Direction {
    Ingress,
    Egress,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Any,
}

fn port<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Option<u16>>, D::Error> {
    let value = Option::<u16>::deserialize(deserializer)?;
    if value == Some(0) {
        return Err(D::Error::custom("port must be at least 1"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, Serialize)]
struct SecurityRule {
    #[serde(deserialize_with = "uuid")]
    id: String,
    direction: Direction,
    protocol: Protocol,
    #[serde(
        default,
        deserialize_with = "port",
        skip_serializing_if = "Option::is_none"
    )]
    port_from: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "port",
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
}

#[derive(Debug, Deserialize, Serialize)]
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
    rules: Vec<SecurityRule>,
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
}

#[derive(Debug, Deserialize, Serialize)]
struct ResponseHeaders {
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
    // POST requires member access and copies preset rules into the group.
    let path = json!({"project": PROJECT, "group": GROUP});
    let params: Path = serde_json::from_value(path.clone()).unwrap();
    assert_eq!(serde_json::to_value(&params).unwrap(), path);
    let method = Method::POST;
    let url = format!(
        "/api/v1/projects/{}/security-groups/{}/apply-preset",
        params.project, params.group
    );
    let headers: Headers = serde_json::from_value(json!({"If-Match": "\"group-v1\""})).unwrap();
    let body = json!({"preset_id": PRESET});
    let decoded: ApplyPresetRequest = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(method, Method::POST);
    assert_eq!(
        url,
        format!("/api/v1/projects/{PROJECT}/security-groups/{GROUP}/apply-preset")
    );
    assert_eq!(
        serde_json::to_value(headers).unwrap(),
        json!({"If-Match": "\"group-v1\""})
    );
    assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    let content_type = "application/json";
    assert_eq!(content_type, "application/json");
}

#[test]
fn path_parameters_are_required_uuids() {
    for field in ["project", "group"] {
        let mut missing = json!({"project": PROJECT, "group": GROUP});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<Path>(missing).is_err());
        for invalid in [json!(null), json!(42), json!("not-a-uuid")] {
            let mut path = json!({"project": PROJECT, "group": GROUP});
            path[field] = invalid;
            assert!(serde_json::from_value::<Path>(path).is_err());
        }
    }
}

#[test]
fn if_match_is_optional_string() {
    let headers: Headers = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    for invalid in [json!(null), json!(42)] {
        assert!(serde_json::from_value::<Headers>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn body_requires_preset_uuid() {
    for invalid in [
        json!({}),
        json!(null),
        json!([]),
        json!({"preset_id": null}),
        json!({"preset_id": 42}),
        json!({"preset_id": "unknown-preset"}),
    ] {
        assert!(serde_json::from_value::<ApplyPresetRequest>(invalid).is_err());
    }
}

#[test]
fn body_allows_additional_members() {
    let body = json!({"preset_id": PRESET, "unexpected": true});
    let decoded: ApplyPresetRequest = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), body);
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"id": GROUP, "vpc": {"id": PROJECT, "name": "fixture-vpc"}, "name": "fixture-group", "description": null, "is_default": false, "rules": [{"id": PRESET, "direction": "ingress", "protocol": "tcp", "port_from": 443, "port_to": 443, "remote_cidr": "10.20.0.0/16", "remote_group": null, "description": null}], "used_by": [], "created_at": "2026-12-19T08:22:00Z", "etag": "\"group-v2\""});
    let group: SecurityGroup = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"ETag": "\"group-v2\""});
    let decoded: ResponseHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(group).unwrap(), body);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    for field in ["id", "vpc", "name", "is_default", "rules", "created_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<SecurityGroup>(missing).is_err());
    }
}

#[test]
fn response_optional_members_and_header_can_be_omitted() {
    let body = json!({"id": GROUP, "vpc": {"id": PROJECT, "name": "fixture-vpc"}, "name": "fixture-group", "is_default": false, "rules": [{"id": PRESET, "direction": "egress", "protocol": "any"}], "created_at": "2026-12-19T08:22:00Z"});
    let group: SecurityGroup = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(group).unwrap(), body);
    let headers: ResponseHeaders = serde_json::from_value(json!({})).unwrap();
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
        field: Some("/preset_id".into()),
        code: ErrorCode::InvalidArgument,
        message: "Expected a preset UUID.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/preset_id", "code": "INVALID_ARGUMENT", "message": "Expected a preset UUID."}]}),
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
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
            None,
        ),
        (
            StatusCode::PRECONDITION_FAILED,
            ErrorCode::PreconditionFailed,
            "precondition-failed",
            "Precondition Failed",
            "PRECONDITION_FAILED",
            None,
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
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

#[derive(Debug, Deserialize, Serialize)]
struct ProblemHeaders {
    #[serde(
        rename = "X-Request-Id",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    request_id: Option<String>,
    #[serde(
        rename = "Retry-After",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    retry_after: Option<i64>,
}

#[test]
fn problem_response_headers_match_contract() {
    for headers in [
        json!({}),
        json!({"X-Request-Id": "fixture-request"}),
        json!({"X-Request-Id": "fixture-request", "Retry-After": 30}),
    ] {
        let decoded: ProblemHeaders = serde_json::from_value(headers.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    }
    assert!(serde_json::from_value::<ProblemHeaders>(json!({"Retry-After": "30"})).is_err());
}
