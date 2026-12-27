//! Verify linkMySso request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /api/v1/me/sso/link requires a password proof and has a self role floor.
struct LinkMySsoRequest {
    method: Method,
    path: &'static str,
    body: PasswordProof,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct PasswordProof {
    current_password: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoRedirect {
    authorization_url: String,
}

struct LinkMySsoResponse {
    status: StatusCode,
    body: SsoRedirect,
}

#[test]
fn link_my_sso_request_matches_contract() {
    let request = LinkMySsoRequest {
        method: Method::POST,
        path: "/api/v1/me/sso/link",
        body: PasswordProof {
            current_password: "synthetic-password".into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/me/sso/link");
    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(encoded, json!({"current_password": "synthetic-password"}));
    assert_eq!(
        serde_json::from_value::<PasswordProof>(encoded).unwrap(),
        request.body
    );
}

#[test]
fn link_my_sso_invalid_request_matches_contract() {
    for invalid in [
        json!({}),
        json!({"current_password": null}),
        json!({"current_password": 42}),
        json!({"current_password": "synthetic-password", "username": "synthetic-user"}),
        json!(null),
    ] {
        assert!(serde_json::from_value::<PasswordProof>(invalid).is_err());
    }
}

#[test]
fn link_my_sso_success_response_matches_contract() {
    let response = LinkMySsoResponse {
        status: StatusCode::OK,
        body: SsoRedirect {
            authorization_url: "https://id.example.test/authorize?state=synthetic".into(),
        },
    };
    assert_eq!(response.status.as_u16(), 200);
    let encoded = serde_json::to_value(&response.body).unwrap();
    assert_eq!(
        encoded,
        json!({"authorization_url": "https://id.example.test/authorize?state=synthetic"})
    );
    assert_eq!(
        serde_json::from_value::<SsoRedirect>(encoded).unwrap(),
        response.body
    );
    for invalid in [
        json!({}),
        json!({"authorization_url": null}),
        json!({"authorization_url": 42}),
        json!(null),
    ] {
        assert!(serde_json::from_value::<SsoRedirect>(invalid).is_err());
    }
}

#[test]
fn link_my_sso_problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: Some("current_password".into()),
        code: ErrorCode::InvalidArgument,
        message: "Required field is missing.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    let conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    let unprocessable = Problem::new(
        "https://nephos.dev/problems/failed-precondition",
        "Failed Precondition",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::FailedPrecondition,
    );
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let unavailable = Problem::new(
        "https://nephos.dev/problems/unavailable",
        "Unavailable",
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::Unavailable,
    );
    let internal = Problem::new(
        "https://nephos.dev/problems/internal",
        "Internal",
        StatusCode::INTERNAL_SERVER_ERROR,
        ErrorCode::Internal,
    );
    let deadline = Problem::new(
        "https://nephos.dev/problems/deadline-exceeded",
        "Deadline Exceeded",
        StatusCode::GATEWAY_TIMEOUT,
        ErrorCode::DeadlineExceeded,
    );

    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/invalid-argument", "title":"Invalid Argument", "status":400, "code":"INVALID_ARGUMENT", "violations":[{"field":"current_password", "code":"INVALID_ARGUMENT", "message":"Required field is missing."}]}),
        ),
        (
            unauthorized,
            json!({"type":"https://nephos.dev/problems/unauthenticated", "title":"Unauthenticated", "status":401, "code":"UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type":"https://nephos.dev/problems/permission-denied", "title":"Permission Denied", "status":403, "code":"PERMISSION_DENIED"}),
        ),
        (
            not_found,
            json!({"type":"https://nephos.dev/problems/not-found", "title":"Not Found", "status":404, "code":"NOT_FOUND"}),
        ),
        (
            conflict,
            json!({"type":"https://nephos.dev/problems/conflict", "title":"Conflict", "status":409, "code":"CONFLICT"}),
        ),
        (
            unprocessable,
            json!({"type":"https://nephos.dev/problems/failed-precondition", "title":"Failed Precondition", "status":422, "code":"FAILED_PRECONDITION"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":30}),
        ),
        (
            unavailable,
            json!({"type":"https://nephos.dev/problems/unavailable", "title":"Unavailable", "status":503, "code":"UNAVAILABLE"}),
        ),
        (
            internal,
            json!({"type":"https://nephos.dev/problems/internal", "title":"Internal", "status":500, "code":"INTERNAL"}),
        ),
        (
            deadline,
            json!({"type":"https://nephos.dev/problems/deadline-exceeded", "title":"Deadline Exceeded", "status":504, "code":"DEADLINE_EXCEEDED"}),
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
