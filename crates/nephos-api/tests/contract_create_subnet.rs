//! Verify createSubnet request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const VPC: &str = "00000000-0000-7000-8000-000000000002";
const SUBNET: &str = "00000000-0000-7000-8000-000000000003";

// This is a member-level write with two UUID path parameters.
struct CreateSubnetRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: CreateSubnetHeaders,
    body: SubnetCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateSubnetPath {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    vpc: String,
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
struct CreateSubnetHeaders {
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

// The schema leaves additional properties open and CIDR syntax descriptive.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SubnetCreate {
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
struct Subnet {
    #[serde(deserialize_with = "uuid")]
    id: String,
    #[serde(deserialize_with = "uuid")]
    vpc_id: String,
    name: String,
    cidr: String,
    gateway_ip: std::net::Ipv4Addr,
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
    let path: CreateSubnetPath =
        serde_json::from_value(json!({"project": PROJECT, "vpc": VPC})).unwrap();
    assert_eq!(
        serde_json::to_value(&path).unwrap(),
        json!({"project": PROJECT, "vpc": VPC})
    );
    let body = json!({"name": "fixture subnet", "cidr": "192.0.2.0/24"});
    let request = CreateSubnetRequest {
        method: Method::POST,
        path: format!(
            "/api/v1/projects/{}/vpcs/{}/subnets",
            path.project, path.vpc
        ),
        content_type: "application/json",
        headers: CreateSubnetHeaders {
            idempotency_key: Some("synthetic-key".into()),
        },
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/subnets")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key": "synthetic-key"})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_parameters_are_required_uuids() {
    for field in ["project", "vpc"] {
        let mut value = json!({"project": PROJECT, "vpc": VPC});
        value.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<CreateSubnetPath>(value).is_err());
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut value = json!({"project": PROJECT, "vpc": VPC});
            value[field] = invalid;
            assert!(serde_json::from_value::<CreateSubnetPath>(value).is_err());
        }
    }
}

#[test]
fn optional_idempotency_header_has_length_limit() {
    let absent: CreateSubnetHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(absent).unwrap(), json!({}));
    for value in ["".to_string(), "é".repeat(255)] {
        assert!(
            serde_json::from_value::<CreateSubnetHeaders>(json!({"Idempotency-Key": value}))
                .is_ok()
        );
    }
    for value in [json!(null), json!(42), json!("é".repeat(256))] {
        assert!(
            serde_json::from_value::<CreateSubnetHeaders>(json!({"Idempotency-Key": value}))
                .is_err()
        );
    }
}

#[test]
fn optional_name_can_be_omitted() {
    let body = json!({"cidr": "192.0.2.0/24"});
    let decoded: SubnetCreate = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(decoded.name, None);
    assert_eq!(serde_json::to_value(decoded).unwrap(), body);
}

#[test]
fn body_requires_cidr_and_correct_types() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!({"cidr": null}),
        json!({"cidr": 42}),
        json!({"cidr": "192.0.2.0/24", "name": null}),
        json!({"cidr": "192.0.2.0/24", "name": false}),
    ] {
        assert!(serde_json::from_value::<SubnetCreate>(body).is_err());
    }
}

#[test]
fn name_length_is_constrained_but_pattern_is_not() {
    for value in ["a".to_string(), "é".repeat(63), "1_Name".to_string()] {
        assert!(
            serde_json::from_value::<SubnetCreate>(json!({"cidr": "192.0.2.0/24", "name": value}))
                .is_ok()
        );
    }
    for value in ["".to_string(), "é".repeat(64)] {
        assert!(
            serde_json::from_value::<SubnetCreate>(json!({"cidr": "192.0.2.0/24", "name": value}))
                .is_err()
        );
    }
}

#[test]
fn schema_allows_unconstrained_cidr_and_extra_members() {
    for (field, value) in [
        ("unknown", json!(true)),
        ("id", json!(SUBNET)),
        ("created_at", json!("2026-12-19T08:22:00Z")),
    ] {
        let mut body = json!({"cidr": "not-a-cidr"});
        body[field] = value;
        let decoded: SubnetCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id": SUBNET, "vpc_id": VPC, "name": "fixture subnet", "cidr": "192.0.2.0/24", "gateway_ip": "192.0.2.1", "free_addresses": 252, "total_addresses": 256, "created_at": "2026-12-19T08:22:00Z", "etag": "\"subnet-v1\""});
    let subnet: Subnet = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location": format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/subnets/{SUBNET}"), "ETag": "\"subnet-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, subnet.etag);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert_eq!(serde_json::to_value(subnet).unwrap(), body);
    for field in ["id", "vpc_id", "name", "cidr", "gateway_ip", "created_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Subnet>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut minimal = body;
    for field in ["free_addresses", "total_addresses", "etag"] {
        minimal.as_object_mut().unwrap().remove(field);
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<Subnet>(minimal.clone()).unwrap()).unwrap(),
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
