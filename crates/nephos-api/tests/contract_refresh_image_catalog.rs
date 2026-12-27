//! Verify refreshImageCatalog request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// The operation declares an optional Idempotency-Key header and no request body.
struct RefreshImageCatalogRequest {
    method: Method,
    path: &'static str,
    headers: RefreshImageCatalogHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RefreshImageCatalogHeaders {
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

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn refresh_image_catalog_request_matches_contract() {
    let request = RefreshImageCatalogRequest {
        method: Method::POST,
        path: "/api/v1/admin/image-catalog/refresh",
        headers: RefreshImageCatalogHeaders {
            idempotency_key: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/image-catalog/refresh");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        encoded,
        json!({"Idempotency-Key": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"})
    );
    assert_eq!(
        serde_json::from_value::<RefreshImageCatalogHeaders>(encoded).unwrap(),
        request.headers
    );
    let empty = RefreshImageCatalogHeaders {
        idempotency_key: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<RefreshImageCatalogHeaders>(json!({})).unwrap(),
        empty
    );
}

#[test]
fn idempotency_key_constraints_match_contract() {
    for valid in [String::new(), "x".repeat(255), "é".repeat(255)] {
        assert!(
            serde_json::from_value::<RefreshImageCatalogHeaders>(json!({"Idempotency-Key": valid}))
                .is_ok()
        );
    }
    for invalid in [
        json!("x".repeat(256)),
        json!("é".repeat(256)),
        json!(42),
        json!(false),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<RefreshImageCatalogHeaders>(
                json!({"Idempotency-Key": invalid})
            )
            .is_err()
        );
    }
    assert!(serde_json::from_value::<RefreshImageCatalogHeaders>(json!(null)).is_err());
}

#[test]
fn refresh_image_catalog_success_response_matches_contract() {
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn refresh_image_catalog_problem_responses_match_contract() {
    for (status, code, slug, title, encoded_code) in [
        (
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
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
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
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
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": encoded_code})
        );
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
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
            ("retry_after_s", json!("30")),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }
}
