//! Verify resetUserPassword request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /admin/users/{user}/password carries the required UserId path parameter
// (uuid). The operation declares no operation-level headers; authentication comes
// from the global session (nephos_session cookie) or token (bearer) security
// schemes, and the session scheme also needs X-CSRF-Token on unsafe methods. The
// operation requires the admin role (x-min-role: admin) and is a write (x-write).
struct ResetUserPasswordRequest {
    method: Method,
    user: String,
    headers: ResetUserPasswordHeaders,
    body: PasswordReset,
}

impl ResetUserPasswordRequest {
    fn path(&self) -> String {
        format!("/api/v1/admin/users/{}/password", self.user)
    }
}

// The contract declares no operation-level headers for this operation, so the
// typed header mirror is empty; serialization round-trips to an empty object.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResetUserPasswordHeaders {}

// UserId is declared as a uuid path parameter in the contract.
fn is_uuid(value: &str) -> bool {
    let parts: Vec<&str> = value.split('-').collect();
    parts.len() == 5
        && parts
            .iter()
            .zip([8usize, 4, 4, 4, 12])
            .all(|(part, len)| part.len() == len && part.chars().all(|c| c.is_ascii_hexdigit()))
}

// PasswordReset has exactly one required property: new_password (string,
// format: password, writeOnly, minLength: 12). The format, writeOnly and
// minLength markers do not change the JSON shape; minLength is server-side
// validation that the serde mirror cannot enforce.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PasswordReset {
    new_password: String,
}

// 204 No Content carries no body on success.
struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

const SYNTHETIC_NEW_PASSWORD: &str = "SYNTHETIC-PASSWORD-NOT-A-REAL-SECRET-0123456789";
const SYNTHETIC_USER_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn reset_user_password_request_matches_contract() {
    let request = ResetUserPasswordRequest {
        method: Method::POST,
        user: SYNTHETIC_USER_ID.into(),
        headers: ResetUserPasswordHeaders {},
        body: PasswordReset {
            // Synthetic placeholder only; never a realistic credential.
            new_password: SYNTHETIC_NEW_PASSWORD.into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert!(is_uuid(&request.user));
    assert!(!is_uuid("not-a-uuid"));
    assert_eq!(
        request.path(),
        "/api/v1/admin/users/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/password"
    );

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({}));
    assert_eq!(
        serde_json::from_value::<ResetUserPasswordHeaders>(headers).unwrap(),
        request.headers
    );

    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(encoded, json!({"new_password": SYNTHETIC_NEW_PASSWORD}));
    assert_eq!(
        serde_json::from_value::<PasswordReset>(encoded.clone()).unwrap(),
        request.body
    );
    // new_password is the only required property and must be a string.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("new_password");
    assert!(serde_json::from_value::<PasswordReset>(missing).is_err());
    for invalid in [json!(42), json!(false), json!(null)] {
        let mut value = encoded.clone();
        value["new_password"] = invalid;
        assert!(
            serde_json::from_value::<PasswordReset>(value).is_err(),
            "invalid new_password"
        );
    }
    assert!(serde_json::from_value::<PasswordReset>(json!(null)).is_err());
    // An empty object is not a valid body: the required field is absent.
    assert!(serde_json::from_value::<PasswordReset>(json!({})).is_err());
}

#[test]
fn reset_user_password_success_response_matches_contract() {
    // 204 No Content: the operation returns no body on success, so the new
    // password is never echoed back in any response.
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
    // The empty body carries no representation of the new password.
    let body_json = serde_json::to_value(response.body).unwrap();
    assert_eq!(body_json, json!(null));
    assert!(!body_json.to_string().contains(SYNTHETIC_NEW_PASSWORD));
}

#[test]
fn reset_user_password_problem_responses_match_contract() {
    // Declared error responses: 400, 401, 403, 404, 409, 422, 429, 503 and the
    // default ServerError. Fixtures cover only the declared errors, one per
    // declared status exercised here.
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::CONFLICT.as_u16(), 409);
    assert_eq!(StatusCode::UNPROCESSABLE_ENTITY.as_u16(), 422);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
    assert_eq!(StatusCode::SERVICE_UNAVAILABLE.as_u16(), 503);

    // No valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // Role too low (T11); the operation requires the admin role.
    let forbidden = Problem::new(
        "https://nephos.dev/problems/forbidden",
        "Forbidden",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // NOT_FOUND also covers users the caller may not see, so ids don't leak (T12).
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
    // Well-formed but breaks a rule, e.g. the account cannot accept a local
    // credential reset (FAILED_PRECONDITION).
    let unprocessable = Problem::new(
        "https://nephos.dev/problems/failed-precondition",
        "Failed Precondition",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::FailedPrecondition,
    );
    // The operation is rate limited.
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
            forbidden,
            json!({
                "type": "https://nephos.dev/problems/forbidden",
                "title": "Forbidden",
                "status": 403,
                "code": "PERMISSION_DENIED"
            }),
        ),
        (
            not_found,
            json!({
                "type": "https://nephos.dev/problems/not-found",
                "title": "Not Found",
                "status": 404,
                "code": "NOT_FOUND"
            }),
        ),
        (
            conflict,
            json!({
                "type": "https://nephos.dev/problems/conflict",
                "title": "Conflict",
                "status": 409,
                "code": "CONFLICT"
            }),
        ),
        (
            unprocessable,
            json!({
                "type": "https://nephos.dev/problems/failed-precondition",
                "title": "Failed Precondition",
                "status": 422,
                "code": "FAILED_PRECONDITION"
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
        // No secret echo: problem bodies never carry the requested password.
        assert!(!encoded.to_string().contains(SYNTHETIC_NEW_PASSWORD));
    }
}
