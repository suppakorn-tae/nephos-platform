//! Verify updateSubnet request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const SUBNET_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";
const IF_MATCH: &str = "\"subnet-v1\"";
const CURRENT_ETAG: &str = "\"subnet-v2\"";
const TAG: &str = CURRENT_ETAG;

// The member-level PATCH requires a body and three UUID path parameters.
struct UpdateSubnetRequest {
    method: Method,
    path: UpdateSubnetPath,
    headers: UpdateHeaders,
    content_type: &'static str,
    body: SubnetUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateSubnetPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vpc: String,
    #[serde(deserialize_with = "uuid_string")]
    subnet: String,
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

// The contract declares SubnetUpdate as a merge patch that still requires name, so a
// body without a name is invalid here. The schema cannot express a no-op patch; that
// inconsistency is recorded by empty_patch_is_invalid_under_the_contract below rather
// than papered over.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct SubnetUpdate {
    #[serde(deserialize_with = "subnet_name")]
    name: String,
}

fn subnet_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !(1..=63).contains(&value.chars().count()) {
        return Err(D::Error::custom("name must have 1 to 63 characters"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Subnet {
    id: String,
    vpc_id: String,
    name: String,
    cidr: String,
    gateway_ip: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    free_addresses: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    total_addresses: Option<i64>,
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
    {
        let body = json!({"name": "renamed-subnet"});
        let request = UpdateSubnetRequest {
            method: Method::PATCH,
            path: serde_json::from_value(
                json!({"project": PROJECT_ID, "vpc": VPC_ID, "subnet": SUBNET_ID}),
            )
            .unwrap(),
            headers: serde_json::from_value(json!({"If-Match": IF_MATCH})).unwrap(),
            content_type: "application/merge-patch+json",
            body: serde_json::from_value(body.clone()).unwrap(),
        };
        assert_eq!(request.method, Method::PATCH);
        assert_eq!(
            format!(
                "/api/v1/projects/{}/vpcs/{}/subnets/{}",
                request.path.project, request.path.vpc, request.path.subnet
            ),
            format!("/api/v1/projects/{PROJECT_ID}/vpcs/{VPC_ID}/subnets/{SUBNET_ID}")
        );
        assert_eq!(
            serde_json::to_value(request.path).unwrap(),
            json!({"project": PROJECT_ID, "vpc": VPC_ID, "subnet": SUBNET_ID})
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
    for field in ["project", "vpc", "subnet"] {
        let mut missing = json!({"project": PROJECT_ID, "vpc": VPC_ID, "subnet": SUBNET_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<UpdateSubnetPath>(missing).is_err());
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT_ID, "vpc": VPC_ID, "subnet": SUBNET_ID});
            path[field] = invalid;
            assert!(serde_json::from_value::<UpdateSubnetPath>(path).is_err());
        }
    }
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<UpdateHeaders>(json!({"If-Match": invalid})).is_err());
    }
}

// The contract lists name as required on a merge-patch body, so an empty patch does not
// match it. A rename-only patch is the only shape the schema can express here.
#[test]
fn empty_patch_is_invalid_under_the_contract() {
    assert!(serde_json::from_value::<SubnetUpdate>(json!({})).is_err());
    assert!(serde_json::from_value::<SubnetUpdate>(json!({"name": ""})).is_err());
}

#[test]
fn invalid_patch_bodies_are_rejected() {
    for invalid in [json!(null), json!([]), json!("patch"), json!(42)] {
        assert!(serde_json::from_value::<SubnetUpdate>(invalid).is_err());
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
        assert!(serde_json::from_value::<SubnetUpdate>(json!({"name": invalid})).is_err());
    }
    for name in ["a".to_string(), "é".repeat(63)] {
        assert!(serde_json::from_value::<SubnetUpdate>(json!({"name": name})).is_ok());
    }
}

#[test]
fn unknown_and_response_only_patch_members_are_rejected() {
    for field in [
        "unexpected",
        "id",
        "vpc_id",
        "cidr",
        "gateway_ip",
        "free_addresses",
        "total_addresses",
        "created_at",
        "etag",
    ] {
        let mut body = json!({});
        body[field] = json!("synthetic");
        assert!(
            serde_json::from_value::<SubnetUpdate>(body).is_err(),
            "{field}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = Subnet {
        id: SUBNET_ID.into(),
        vpc_id: VPC_ID.into(),
        name: "synthetic-subnet".into(),
        cidr: "10.20.0.0/24".into(),
        gateway_ip: "10.20.0.1".into(),
        free_addresses: Some(250),
        total_addresses: Some(256),
        created_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": SUBNET_ID, "vpc_id": VPC_ID, "name": "synthetic-subnet",
            "cidr": "10.20.0.0/24", "gateway_ip": "10.20.0.1", "free_addresses": 250,
            "total_addresses": 256, "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<Subnet>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in ["id", "vpc_id", "name", "cidr", "gateway_ip", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Subnet>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["free_addresses", "total_addresses", "etag"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Subnet>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<Subnet>(null).is_err(),
            "null {field}"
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
