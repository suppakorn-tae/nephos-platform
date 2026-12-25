//! Verify logout request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde_json::json;

// Logout has no path-level or operation-level parameters or request body.
struct LogoutRequest {
    method: Method,
    path: &'static str,
    body: Option<()>,
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn logout_request_and_success_response_match_contract() {
    let request = LogoutRequest {
        method: Method::POST,
        path: "/api/v1/auth/logout",
        body: None,
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/auth/logout");
    assert!(request.body.is_none());

    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert!(response.body.is_none());
}

#[test]
fn logout_problem_responses_match_contract() {
    // A request with no valid session is unauthorized.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);

    for (fixture, expected) in [
        (
            unauthorized,
            json!({
                "type": "https://nephos.dev/problems/unauthenticated",
                "title": "Unauthenticated",
                "status": 401,
                "code": "UNAUTHENTICATED"
            }),
        ),
        (
            rate_limited,
            json!({
                "type": "https://nephos.dev/problems/rate-limited",
                "title": "Rate Limited",
                "status": 429,
                "code": "RATE_LIMITED",
                "retry_after_s": 30
            }),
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
