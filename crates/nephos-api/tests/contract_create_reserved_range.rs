//! Verify createReservedRange request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// The operation is an admin-only write. Idempotency-Key is optional and has
// a maximum length of 255 Unicode characters, with no minimum or UUID format.
struct CreateReservedRangeRequest {
    method: Method,
    path: &'static str,
    content_type: &'static str,
    headers: CreateReservedRangeHeaders,
    body: ReservedRangeCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateReservedRangeHeaders {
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

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The schema requires both strings and does not constrain additional properties
// or encode the CIDR description as a pattern or format.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ReservedRangeCreate {
    cidr: String,
    label: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ReservedRange {
    id: String,
    cidr: String,
    label: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    conflicting_vpcs: Option<Vec<Ref>>,
    created_at: String,
}

#[test]
fn create_reserved_range_request_matches_contract() {
    let request = CreateReservedRangeRequest {
        method: Method::POST,
        path: "/api/v1/admin/reserved-ranges",
        content_type: "application/json",
        headers: CreateReservedRangeHeaders {
            idempotency_key: Some("synthetic-key".into()),
        },
        body: ReservedRangeCreate {
            cidr: "10.20.0.0/16".into(),
            label: "Synthetic reservation".into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/reserved-ranges");
    assert_eq!(request.content_type, "application/json");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"Idempotency-Key": "synthetic-key"}));
    assert_eq!(
        serde_json::from_value::<CreateReservedRangeHeaders>(headers).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"cidr": "10.20.0.0/16", "label": "Synthetic reservation"})
    );
    assert_eq!(
        serde_json::from_value::<ReservedRangeCreate>(body).unwrap(),
        request.body
    );
}

#[test]
fn optional_idempotency_header_matches_contract() {
    assert_eq!(
        serde_json::to_value(CreateReservedRangeHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<CreateReservedRangeHeaders>(json!({})).is_ok());
    for value in ["".to_string(), "x".repeat(255), "é".repeat(255)] {
        assert!(
            serde_json::from_value::<CreateReservedRangeHeaders>(json!({"Idempotency-Key": value}))
                .is_ok()
        );
    }
    for value in [
        json!(null),
        json!(42),
        json!("x".repeat(256)),
        json!("é".repeat(256)),
    ] {
        assert!(
            serde_json::from_value::<CreateReservedRangeHeaders>(json!({"Idempotency-Key": value}))
                .is_err()
        );
    }
}

#[test]
fn create_reserved_range_body_required_fields_and_types() {
    let body = json!({"cidr": "192.0.2.0/24", "label": "Documentation"});
    for field in ["cidr", "label"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ReservedRangeCreate>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!(42), json!(false), json!(null), json!([])] {
            let mut value = body.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<ReservedRangeCreate>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    assert!(serde_json::from_value::<ReservedRangeCreate>(json!(null)).is_err());
}

#[test]
fn create_schema_does_not_encode_semantic_or_extra_property_restrictions() {
    // The CIDR description expresses intent, but no format or pattern rejects
    // malformed text. Additional properties are allowed by default, including
    // names used by the response. These cases must not be claimed schema errors.
    for extra in [
        json!({"unknown": true}),
        json!({"id": "synthetic"}),
        json!({"conflicting_vpcs": []}),
    ] {
        let mut body = json!({"cidr": "not-a-cidr", "label": ""});
        body.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        assert!(serde_json::from_value::<ReservedRangeCreate>(body).is_ok());
    }
}

#[test]
fn create_reserved_range_success_matches_contract() {
    let fixture = ReservedRange {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        cidr: "10.20.0.0/16".into(),
        label: "Synthetic reservation".into(),
        conflicting_vpcs: Some(vec![Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "synthetic-vpc".into(),
        }]),
        created_at: "2026-12-19T08:22:00Z".into(),
    };
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    // The 201 response also declares string Location and ETag headers.
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "cidr": "10.20.0.0/16", "label": "Synthetic reservation", "conflicting_vpcs": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "synthetic-vpc"}], "created_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<ReservedRange>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["id", "cidr", "label", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ReservedRange>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut without_conflicts = encoded.clone();
    without_conflicts
        .as_object_mut()
        .unwrap()
        .remove("conflicting_vpcs");
    assert!(serde_json::from_value::<ReservedRange>(without_conflicts).is_ok());
    for invalid in [
        json!(null),
        json!(42),
        json!([{"id": "id"}]),
        json!([{"name": "name"}]),
    ] {
        let mut body = encoded.clone();
        body["conflicting_vpcs"] = invalid;
        assert!(serde_json::from_value::<ReservedRange>(body).is_err());
    }
}

#[test]
fn create_reserved_range_problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: Some("/cidr".into()),
        code: ErrorCode::InvalidArgument,
        message: "Expected an IPv4 CIDR.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let cases = [
        (
            bad_request,
            json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/cidr", "code": "INVALID_ARGUMENT", "message": "Expected an IPv4 CIDR."}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/conflict",
                "Conflict",
                StatusCode::CONFLICT,
                ErrorCode::RangeOverlap,
            ),
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "RANGE_OVERLAP"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/idempotency-key-reused",
                "Idempotency Key Reused",
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::IdempotencyKeyReused,
            ),
            json!({"type": "https://nephos.dev/problems/idempotency-key-reused", "title": "Idempotency Key Reused", "status": 422, "code": "IDEMPOTENCY_KEY_REUSED"}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unavailable",
                "Unavailable",
                StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::Unavailable,
            ),
            json!({"type": "https://nephos.dev/problems/unavailable", "title": "Unavailable", "status": 503, "code": "UNAVAILABLE"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type": "https://nephos.dev/problems/internal", "title": "Internal", "status": 500, "code": "INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type": "https://nephos.dev/problems/deadline-exceeded", "title": "Deadline Exceeded", "status": 504, "code": "DEADLINE_EXCEEDED"}),
        ),
    ];
    for (fixture, expected) in cases {
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        for field in ["type", "title", "status", "code"] {
            let mut missing = encoded.clone();
            missing.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(missing).is_err(),
                "missing {field}"
            );
        }
    }
}
