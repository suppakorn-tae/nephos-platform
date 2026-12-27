//! Verify authorizeMyPassword request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

// POST has no parameters or request body; its role floor is self.
struct AuthorizeMyPasswordRequest {
    method: Method,
    path: &'static str,
    parameters: AuthorizeMyPasswordParameters,
    body: Option<NoBody>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct AuthorizeMyPasswordParameters {}

// A present JSON value, including null, is still a request body.
struct NoBody;

impl<'de> Deserialize<'de> for NoBody {
    fn deserialize<D: Deserializer<'de>>(_deserializer: D) -> Result<Self, D::Error> {
        Err(D::Error::custom("request body is not allowed"))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoRedirect {
    authorization_url: String,
}

struct SsoRedirectResponse {
    status: StatusCode,
    body: SsoRedirect,
}

#[test]
fn authorize_my_password_request_matches_contract() {
    let request = AuthorizeMyPasswordRequest {
        method: Method::POST,
        path: "/api/v1/me/password/authorize",
        parameters: AuthorizeMyPasswordParameters {},
        body: None,
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/me/password/authorize");
    assert_eq!(
        serde_json::to_value(&request.parameters).unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<AuthorizeMyPasswordParameters>(json!({})).unwrap(),
        request.parameters
    );
    assert!(
        serde_json::from_value::<AuthorizeMyPasswordParameters>(json!({"unexpected": "value"}))
            .is_err()
    );
    assert!(request.body.is_none());
    for body in [
        json!(null),
        json!({}),
        json!([]),
        json!("body"),
        json!(42),
        json!(true),
    ] {
        assert!(serde_json::from_value::<NoBody>(body).is_err());
    }
}

#[test]
fn authorize_my_password_success_response_matches_contract() {
    let response = SsoRedirectResponse {
        status: StatusCode::OK,
        body: SsoRedirect {
            authorization_url: "https://idp.example.test/authorize".into(),
        },
    };
    assert_eq!(response.status.as_u16(), 200);
    let encoded = serde_json::to_value(&response.body).unwrap();
    assert_eq!(
        encoded,
        json!({"authorization_url": "https://idp.example.test/authorize"})
    );
    assert_eq!(
        serde_json::from_value::<SsoRedirect>(encoded).unwrap(),
        response.body
    );
    assert!(serde_json::from_value::<SsoRedirect>(json!({})).is_err());
    for invalid in [json!(42), json!(false), json!(null), json!({}), json!([])] {
        assert!(
            serde_json::from_value::<SsoRedirect>(json!({"authorization_url": invalid})).is_err()
        );
    }
}

#[test]
fn authorize_my_password_problem_responses_match_contract() {
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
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
