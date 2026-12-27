//! Verify createVpc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const VPC: &str = "00000000-0000-7000-8000-000000000002";

// This is a member-level write with a required project path parameter.
struct CreateVpcRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: CreateVpcHeaders,
    body: VpcCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateVpcPath {
    #[serde(deserialize_with = "uuid")]
    project: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected UUID"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateVpcHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !(1..=63).contains(&value.chars().count()) {
        return Err(D::Error::custom("name must contain 1 to 63 characters"));
    }
    Ok(Some(value))
}

// CIDR syntax is descriptive, and additional properties are open in the schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcCreate {
    #[serde(
        default,
        deserialize_with = "name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    cidr: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    first_subnet: Option<FirstSubnet>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    nat: Option<bool>,
    #[serde(flatten)]
    extra: Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct FirstSubnet {
    #[serde(
        default,
        deserialize_with = "name",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
    cidr: String,
    #[serde(flatten)]
    extra: Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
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
    #[serde(deserialize_with = "uuid")]
    id: String,
    #[serde(deserialize_with = "uuid")]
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
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_by: Option<Option<Ref>>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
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
fn request_matches_contract() {
    let path: CreateVpcPath = serde_json::from_value(json!({"project": PROJECT})).unwrap();
    let body = json!({"name": "fixture vpc", "cidr": "192.0.2.0/24", "first_subnet": {"name": "fixture subnet", "cidr": "192.0.2.0/25"}, "nat": true});
    let request = CreateVpcRequest {
        method: Method::POST,
        path: format!("/api/v1/projects/{}/vpcs", path.project),
        content_type: "application/json",
        headers: CreateVpcHeaders {
            idempotency_key: Some("synthetic-key".into()),
        },
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, format!("/api/v1/projects/{PROJECT}/vpcs"));
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(path).unwrap(),
        json!({"project": PROJECT})
    );
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key": "synthetic-key"})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn project_path_is_required_uuid() {
    for value in [
        json!({}),
        json!({"project": "not-a-uuid"}),
        json!({"project": 42}),
        json!({"project": null}),
    ] {
        assert!(serde_json::from_value::<CreateVpcPath>(value).is_err());
    }
}

#[test]
fn optional_idempotency_header_has_length_limit() {
    let absent: CreateVpcHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(absent).unwrap(), json!({}));
    for value in ["".to_string(), "é".repeat(255)] {
        assert!(
            serde_json::from_value::<CreateVpcHeaders>(json!({"Idempotency-Key": value})).is_ok()
        );
    }
    for value in [json!(null), json!(42), json!("é".repeat(256))] {
        assert!(
            serde_json::from_value::<CreateVpcHeaders>(json!({"Idempotency-Key": value})).is_err()
        );
    }
}

#[test]
fn optional_members_can_be_omitted() {
    for body in [
        json!({"cidr": "192.0.2.0/24"}),
        json!({"cidr": "192.0.2.0/24", "first_subnet": {"cidr": "192.0.2.0/25"}}),
    ] {
        let decoded: VpcCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn body_requires_cidrs_and_correct_types() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!({"cidr": null}),
        json!({"cidr": 42}),
        json!({"cidr": "x", "name": null}),
        json!({"cidr": "x", "nat": 1}),
        json!({"cidr": "x", "first_subnet": null}),
        json!({"cidr": "x", "first_subnet": {}}),
        json!({"cidr": "x", "first_subnet": {"cidr": false}}),
        json!({"cidr": "x", "first_subnet": {"cidr": "x", "name": null}}),
    ] {
        assert!(serde_json::from_value::<VpcCreate>(body).is_err());
    }
}

#[test]
fn names_have_length_limits_without_a_pattern() {
    for value in ["a".to_string(), "é".repeat(63), "1_Name".to_string()] {
        assert!(
            serde_json::from_value::<VpcCreate>(
                json!({"cidr": "x", "name": value, "first_subnet": {"cidr": "x", "name": value}})
            )
            .is_ok()
        );
    }
    for value in ["".to_string(), "é".repeat(64)] {
        assert!(serde_json::from_value::<VpcCreate>(json!({"cidr": "x", "name": value})).is_err());
        assert!(
            serde_json::from_value::<VpcCreate>(
                json!({"cidr": "x", "first_subnet": {"cidr": "x", "name": value}})
            )
            .is_err()
        );
    }
}

#[test]
fn schema_leaves_cidr_and_extra_members_open() {
    for (field, value) in [
        ("unknown", json!(true)),
        ("id", json!(VPC)),
        ("created_at", json!("2026-12-19T08:22:00Z")),
        ("etag", json!("\"v1\"")),
        ("vni", json!(-1)),
    ] {
        let mut body = json!({"cidr": "not-a-cidr", "first_subnet": {"cidr": "also-not-a-cidr", "unknown": true}});
        body[field] = value;
        let decoded: VpcCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id": VPC, "project_id": PROJECT, "name": "fixture vpc", "cidr": "192.0.2.0/24", "vni": 100, "is_default": false, "state": "record_only", "owner_project": {"id": PROJECT, "name": "fixture project"}, "shared_with": [], "peered_with": [], "subnet_count": 1, "created_by": {"id": PROJECT, "name": "fixture user"}, "created_at": "2026-12-19T08:22:00Z", "etag": "\"vpc-v1\""});
    let vpc: Vpc = serde_json::from_value(body.clone()).unwrap();
    let headers =
        json!({"Location": format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}"), "ETag": "\"vpc-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, vpc.etag);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert_eq!(serde_json::to_value(vpc).unwrap(), body);
    for field in [
        "id",
        "project_id",
        "name",
        "cidr",
        "state",
        "owner_project",
        "created_at",
    ] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut minimal = body;
    for field in [
        "vni",
        "is_default",
        "shared_with",
        "peered_with",
        "subnet_count",
        "created_by",
        "etag",
    ] {
        minimal.as_object_mut().unwrap().remove(field);
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<Vpc>(minimal.clone()).unwrap()).unwrap(),
        minimal
    );
    assert!(serde_json::from_value::<CreatedHeaders>(json!({})).is_ok());
}
fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_problem_details_include_field_violations() {
    let problem_type = "https://nephos.dev/problems/invalid-argument";
    let mut fixture = Problem::new(
        problem_type,
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    let message = "Expected an IPv4 CIDR with a prefix length of 0 to 32.";
    fixture.violations = Some(vec![Violation {
        field: Some("/cidr".into()),
        code: ErrorCode::InvalidArgument,
        message: message.into(),
        limit: None,
        requested: None,
        used: None,
    }]);

    assert_problem(
        fixture,
        json!({
            "type": problem_type,
            "title": "Invalid Argument",
            "status": 400,
            "code": "INVALID_ARGUMENT",
            "violations": [{"field": "/cidr", "code": "INVALID_ARGUMENT", "message": message}]
        }),
    );
}

#[test]
fn other_problem_responses_match_contract() {
    for (status, code, slug, title, code_text, retry_after_s) in [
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
            ErrorCode::RangeOverlap,
            "range-overlap",
            "Range Overlap",
            "RANGE_OVERLAP",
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
            ErrorCode::RangeReserved,
            "range-reserved",
            "Range Reserved",
            "RANGE_RESERVED",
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
        fixture.retry_after_s = retry_after_s;
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status.as_u16(),
            "code": code_text
        });
        if let Some(seconds) = retry_after_s {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
