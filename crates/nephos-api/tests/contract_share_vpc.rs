//! Verify shareVpc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const VPC: &str = "00000000-0000-7000-8000-000000000002";
const SHARED_PROJECT: &str = "00000000-0000-7000-8000-000000000003";
const KEY: &str = "fixture-share-key";

// Both projects require owner access. The header is optional, as declared.
struct ShareVpcRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: ShareHeaders,
    body: VpcShareCreate,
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

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SharePath {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    vpc: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ShareHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

// VpcShareCreate has no additionalProperties restriction.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcShareCreate {
    #[serde(deserialize_with = "uuid")]
    project_id: String,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcShare {
    project: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    shared_by: Option<Option<Ref>>,
    shared_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    workload_count: Option<i64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreatedHeaders {
    #[serde(
        rename = "Location",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    location: Option<String>,
    #[serde(
        rename = "ETag",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn share_vpc_request_matches_contract() {
    let path = json!({"project": PROJECT, "vpc": VPC});
    let params: SharePath = serde_json::from_value(path.clone()).unwrap();
    assert_eq!(serde_json::to_value(&params).unwrap(), path);
    let body = json!({"project_id": SHARED_PROJECT});
    let request = ShareVpcRequest {
        method: Method::POST,
        path: format!(
            "/api/v1/projects/{}/vpcs/{}/shares",
            params.project, params.vpc
        ),
        content_type: "application/json",
        headers: ShareHeaders {
            idempotency_key: Some(KEY.into()),
        },
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/shares")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key": KEY})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_parameters_are_required_uuids() {
    for field in ["project", "vpc"] {
        let mut missing = json!({"project": PROJECT, "vpc": VPC});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<SharePath>(missing).is_err());
        for invalid in [json!(null), json!(42), json!("not-a-uuid")] {
            let mut path = json!({"project": PROJECT, "vpc": VPC});
            path[field] = invalid;
            assert!(serde_json::from_value::<SharePath>(path).is_err());
        }
    }
}

#[test]
fn idempotency_header_is_optional_and_limited_to_255_characters() {
    let headers: ShareHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    assert!(
        serde_json::from_value::<ShareHeaders>(json!({"Idempotency-Key": "a".repeat(255)})).is_ok()
    );
    for invalid in [json!(null), json!(42), json!("a".repeat(256))] {
        assert!(
            serde_json::from_value::<ShareHeaders>(json!({"Idempotency-Key": invalid})).is_err()
        );
    }
}

#[test]
fn request_body_requires_project_id_uuid() {
    for invalid in [
        json!({}),
        json!({"id": SHARED_PROJECT}),
        json!(null),
        json!([]),
        json!({"project_id": null}),
        json!({"project_id": 42}),
        json!({"project_id": "not-a-uuid"}),
    ] {
        assert!(serde_json::from_value::<VpcShareCreate>(invalid).is_err());
    }
}

#[test]
fn request_body_allows_undeclared_members() {
    // An id is not a substitute for project_id, but additional members are open.
    let body = json!({"project_id": SHARED_PROJECT, "id": VPC, "unexpected": true});
    let decoded: VpcShareCreate = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), body);
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"project": {"id": SHARED_PROJECT, "name": "fixture-project"}, "shared_by": {"id": PROJECT, "name": "fixture-owner"}, "shared_at": "2026-12-19T08:22:00Z", "workload_count": 0});
    let share: VpcShare = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location": format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/shares/{SHARED_PROJECT}"), "ETag": "\"share-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(serde_json::to_value(share).unwrap(), body);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    for field in ["project", "shared_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<VpcShare>(missing).is_err());
    }
    for invalid in [
        json!({"id": SHARED_PROJECT}),
        json!({"name": "fixture"}),
        json!({"id": "bad", "name": "fixture"}),
    ] {
        let mut value = body.clone();
        value["project"] = invalid;
        assert!(serde_json::from_value::<VpcShare>(value).is_err());
    }
}

#[test]
fn response_optional_members_and_headers_can_be_omitted() {
    let minimal = json!({"project": {"id": SHARED_PROJECT, "name": "fixture-project"}, "shared_at": "2026-12-19T08:22:00Z"});
    let share: VpcShare = serde_json::from_value(minimal.clone()).unwrap();
    assert_eq!(serde_json::to_value(share).unwrap(), minimal);
    let headers: CreatedHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    let mut null_actor = minimal;
    null_actor["shared_by"] = json!(null);
    let share: VpcShare = serde_json::from_value(null_actor.clone()).unwrap();
    assert_eq!(serde_json::to_value(share).unwrap(), null_actor);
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
        field: Some("/project_id".into()),
        code: ErrorCode::InvalidArgument,
        message: "Expected a project UUID.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/project_id", "code": "INVALID_ARGUMENT", "message": "Expected a project UUID."}]}),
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
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
