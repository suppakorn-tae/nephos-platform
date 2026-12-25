//! Verify changeMyPassword request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /me/password has no path-level or operation-level parameters.
struct ChangeMyPasswordRequest {
    method: Method,
    path: &'static str,
    body: PasswordChange,
}

// Both PasswordChange properties are required strings. The format: password and
// writeOnly markers do not change the JSON shape; minLength on new_password is
// server-side validation that the serde mirror cannot enforce.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PasswordChange {
    current_password: String,
    new_password: String,
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn change_my_password_request_matches_contract() {
    let request = ChangeMyPasswordRequest {
        method: Method::POST,
        path: "/api/v1/me/password",
        body: PasswordChange {
            current_password: "SYNTHETIC-CURRENT-PASSWORD-PLACEHOLDER".into(),
            new_password: "SYNTHETIC-NEW-PASSWORD-PLACEHOLDER".into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/me/password");
    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "current_password": "SYNTHETIC-CURRENT-PASSWORD-PLACEHOLDER",
            "new_password": "SYNTHETIC-NEW-PASSWORD-PLACEHOLDER"
        })
    );
    assert_eq!(
        serde_json::from_value::<PasswordChange>(encoded.clone()).unwrap(),
        request.body
    );
    for field in ["current_password", "new_password"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PasswordChange>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [json!(42), json!(false)] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<PasswordChange>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    assert!(serde_json::from_value::<PasswordChange>(json!(null)).is_err());
}

#[test]
fn change_my_password_success_response_matches_contract() {
    // 204 No Content: the operation returns no body on success.
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn change_my_password_problem_responses_match_contract() {
    // A request without a valid session is unauthorized; the operation is rate limited.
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
