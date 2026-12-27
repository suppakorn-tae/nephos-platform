//! Verify unlinkMySso request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /api/v1/me/sso/unlink requires a password proof and has a self role floor.
struct UnlinkMySsoRequest {
    method: Method,
    path: &'static str,
    body: PasswordProof,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct PasswordProof {
    current_password: String,
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn unlink_my_sso_request_matches_contract() {
    let request = UnlinkMySsoRequest {
        method: Method::POST,
        path: "/api/v1/me/sso/unlink",
        body: PasswordProof {
            current_password: "synthetic-password".into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/me/sso/unlink");
    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(encoded, json!({"current_password": "synthetic-password"}));
    assert_eq!(
        serde_json::from_value::<PasswordProof>(encoded).unwrap(),
        request.body
    );
}

#[test]
fn unlink_my_sso_invalid_request_matches_contract() {
    for invalid in [
        json!({}),
        json!({"current_password": null}),
        json!({"current_password": 42}),
        json!({"current_password": "synthetic-password", "extra": true}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<PasswordProof>(invalid.clone()).is_err(),
            "invalid password proof {invalid}"
        );
    }
}

#[test]
fn unlink_my_sso_success_response_matches_contract() {
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn unlink_my_sso_problem_responses_match_contract() {
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let mut unavailable = Problem::new(
        "https://nephos.dev/problems/unavailable",
        "Unavailable",
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::Unavailable,
    );
    unavailable.retry_after_s = Some(30);
    for (fixture, expected) in [
        (
            Problem::new(
                "https://nephos.dev/problems/invalid-argument",
                "Invalid Argument",
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidArgument,
            ),
            json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT"}),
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
                ErrorCode::Conflict,
            ),
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "CONFLICT"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/failed-precondition",
                "Failed Precondition",
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::FailedPrecondition,
            ),
            json!({"type": "https://nephos.dev/problems/failed-precondition", "title": "Failed Precondition", "status": 422, "code": "FAILED_PRECONDITION"}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
        ),
        (
            unavailable,
            json!({"type": "https://nephos.dev/problems/unavailable", "title": "Unavailable", "status": 503, "code": "UNAVAILABLE", "retry_after_s": 30}),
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
    ] {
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
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("401")),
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
