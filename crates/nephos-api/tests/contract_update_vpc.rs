//! Verify updateVpc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const IF_MATCH: &str = "\"vpc-v1\"";
const CURRENT_ETAG: &str = "\"vpc-v2\"";
const TAG: &str = CURRENT_ETAG;

// The member-level PATCH requires a body and two UUID path parameters.
struct UpdateVpcRequest {
    method: Method,
    path: UpdateVpcPath,
    headers: UpdateHeaders,
    content_type: &'static str,
    body: VpcUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateVpcPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vpc: String,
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcUpdate {
    #[serde(
        default,
        deserialize_with = "optional_name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    // VpcUpdate does not close additional properties or define their semantics.
    #[serde(flatten)]
    additional: Map<String, Value>,
}

fn optional_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !(1..=63).contains(&value.chars().count()) {
        return Err(D::Error::custom("name must have 1 to 63 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum VpcState {
    RecordOnly,
    Active,
    InConflict,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Vpc {
    id: String,
    project_id: String,
    name: String,
    cidr: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vni: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_default: Option<bool>,
    state: VpcState,
    owner_project: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    shared_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    peered_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    subnet_count: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    for body in [json!({}), json!({"name": "renamed-vpc"})] {
        let request = UpdateVpcRequest {
            method: Method::PATCH,
            path: serde_json::from_value(json!({"project": PROJECT_ID, "vpc": VPC_ID})).unwrap(),
            headers: serde_json::from_value(json!({"If-Match": IF_MATCH})).unwrap(),
            content_type: "application/merge-patch+json",
            body: serde_json::from_value(body.clone()).unwrap(),
        };
        assert_eq!(request.method, Method::PATCH);
        assert_eq!(
            format!(
                "/api/v1/projects/{}/vpcs/{}",
                request.path.project, request.path.vpc
            ),
            format!("/api/v1/projects/{PROJECT_ID}/vpcs/{VPC_ID}")
        );
        assert_eq!(
            serde_json::to_value(request.path).unwrap(),
            json!({"project": PROJECT_ID, "vpc": VPC_ID})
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
    for field in ["project", "vpc"] {
        let mut missing = json!({"project": PROJECT_ID, "vpc": VPC_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<UpdateVpcPath>(missing).is_err());
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT_ID, "vpc": VPC_ID});
            path[field] = invalid;
            assert!(serde_json::from_value::<UpdateVpcPath>(path).is_err());
        }
    }
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<UpdateHeaders>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn invalid_patch_bodies_are_rejected() {
    for invalid in [json!(null), json!([]), json!("patch"), json!(42)] {
        assert!(serde_json::from_value::<VpcUpdate>(invalid).is_err());
    }
    for invalid in [
        json!(null),
        json!(42),
        json!(false),
        json!([]),
        json!({}),
        json!(""),
        json!("a".repeat(64)),
    ] {
        assert!(serde_json::from_value::<VpcUpdate>(json!({"name": invalid})).is_err());
    }
    for name in ["a".to_string(), "é".repeat(63)] {
        assert!(serde_json::from_value::<VpcUpdate>(json!({"name": name})).is_ok());
    }
}

#[test]
fn additional_patch_members_are_open() {
    let body = json!({"unexpected": true, "id": VPC_ID, "created_at": "not-a-date", "etag": 42, "cidr": false});
    let patch: VpcUpdate = serde_json::from_value(body.clone()).unwrap();
    assert!(patch.name.is_none());
    assert_eq!(serde_json::to_value(patch).unwrap(), body);
}

#[test]
fn success_response_matches_contract() {
    let fixture = Vpc {
        id: VPC_ID.into(),
        project_id: PROJECT_ID.into(),
        name: "synthetic-vpc".into(),
        cidr: "10.20.0.0/16".into(),
        vni: Some(1234),
        is_default: Some(true),
        state: VpcState::Active,
        owner_project: Ref {
            id: PROJECT_ID.into(),
            name: "synthetic-project".into(),
        },
        shared_with: Some(vec![]),
        peered_with: Some(vec![]),
        subnet_count: Some(1),
        created_by: Some(Ref {
            id: VPC_ID.into(),
            name: "synthetic-user".into(),
        }),
        created_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": VPC_ID, "project_id": PROJECT_ID, "name": "synthetic-vpc", "cidr": "10.20.0.0/16",
            "vni": 1234, "is_default": true, "state": "active",
            "owner_project": {"id": PROJECT_ID, "name": "synthetic-project"},
            "shared_with": [], "peered_with": [], "subnet_count": 1,
            "created_by": {"id": VPC_ID, "name": "synthetic-user"},
            "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<Vpc>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in [
        "id",
        "project_id",
        "name",
        "cidr",
        "state",
        "owner_project",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "vni",
        "is_default",
        "shared_with",
        "peered_with",
        "subnet_count",
        "etag",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(serde_json::from_value::<Vpc>(null).is_err(), "null {field}");
    }
    let mut nullable = encoded.clone();
    nullable["created_by"] = json!(null);
    assert!(serde_json::from_value::<Vpc>(nullable).is_ok());
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("created_by");
    assert!(serde_json::from_value::<Vpc>(missing).is_ok());
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["owner_project"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_err(),
            "missing owner_project.{field}"
        );
    }
    let mut invalid = encoded;
    invalid["state"] = json!("unknown");
    assert!(serde_json::from_value::<Vpc>(invalid).is_err());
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
    let message = "Name must be between 1 and 63 characters.";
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
