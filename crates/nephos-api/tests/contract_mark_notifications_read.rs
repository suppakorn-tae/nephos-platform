//! Verify markNotificationsRead request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /api/v1/notifications/read advances the account cursor monotonically
// to the supplied visible notification ID; older marks are no-ops and unknown
// or inaccessible forward IDs are refused with 404. It has no path parameters,
// and the contract declares no operation-level headers or query parameters.
// Authentication comes from the global session (nephos_session cookie) or
// token (bearer) security schemes, and the session scheme also needs
// X-CSRF-Token on this unsafe method. The role floor is self (x-min-role:
// self) and it is a write (x-write: true) over the account and notification
// tables.
struct MarkNotificationsReadRequest {
    method: Method,
    path: &'static str,
    headers: MarkNotificationsReadHeaders,
    body: ReadMark,
}

// The contract declares no headers for markNotificationsRead (unlike
// createSshKey's Idempotency-Key or setQuotaDefaults' If-Match), so the mirror
// stays empty.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct MarkNotificationsReadHeaders {}

// ReadMark has one required property, through_id: an integer with minimum: 0
// ("everything up to and including this id is read"). The minimum bound is
// server-side validation that the serde mirror cannot enforce, so the mirror
// rejects non-integers but not negative values. The requestBody is required
// and sent as application/json.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ReadMark {
    through_id: i64,
}

// The only declared success is 204 No Content: the mark was applied (or was a
// no-op for an older cursor) and there is no body to return.
struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn mark_notifications_read_request_matches_contract() {
    let request = MarkNotificationsReadRequest {
        method: Method::POST,
        path: "/api/v1/notifications/read",
        headers: MarkNotificationsReadHeaders {},
        body: ReadMark { through_id: 42 },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/notifications/read");

    // The contract declares no headers, so the header mirror is an empty object.
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({}));
    assert_eq!(
        serde_json::from_value::<MarkNotificationsReadHeaders>(headers).unwrap(),
        request.headers
    );

    // The required body is a ReadMark object whose only property, through_id,
    // is required.
    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(encoded, json!({"through_id": 42}));
    assert_eq!(
        serde_json::from_value::<ReadMark>(encoded.clone()).unwrap(),
        request.body
    );
    // through_id is required: an empty object or a missing through_id fails.
    assert!(serde_json::from_value::<ReadMark>(json!({})).is_err());
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("through_id");
    assert!(serde_json::from_value::<ReadMark>(missing).is_err());
    // Only an integer is a valid notification id; strings, booleans, floats,
    // arrays and an explicit null are rejected. (minimum: 0 stays server-side.)
    for invalid in [json!("42"), json!(true), json!(4.2), json!([]), json!(null)] {
        assert!(
            serde_json::from_value::<ReadMark>(json!({"through_id": invalid})).is_err(),
            "invalid through_id {invalid}"
        );
    }
    // The body itself must be an object.
    assert!(serde_json::from_value::<ReadMark>(json!(null)).is_err());
    assert!(serde_json::from_value::<ReadMark>(json!("not-an-object")).is_err());
    // through_id: 0 is contract-legal and round-trips as an integer.
    assert_eq!(
        serde_json::from_value::<ReadMark>(json!({"through_id": 0})).unwrap(),
        ReadMark { through_id: 0 }
    );
}

#[test]
fn mark_notifications_read_success_response_matches_contract() {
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
fn mark_notifications_read_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 422, 429, 503 and a
    // default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 404 and 429 only.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the declared response allows PERMISSION_DENIED (role too low, T11)
    // or CSRF_MISMATCH. The role floor is self, so every authenticated account
    // meets it; the realistic trigger on this write is a failed CSRF
    // double-submit on the cookie session. The fixture uses PERMISSION_DENIED
    // to stay consistent with the sibling contract fixtures.
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: the through_id is unknown or not visible to this account, so ids
    // don't leak (T12).
    let mut not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    not_found.detail =
        Some("The notification id is unknown or not visible to this account.".into());
    // 429: RATE_LIMITED with a retry hint.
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND", "detail": "The notification id is unknown or not visible to this account."}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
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
            ("status", json!("invalid")),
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
