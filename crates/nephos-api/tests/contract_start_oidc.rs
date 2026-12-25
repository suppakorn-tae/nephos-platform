//! Verify startOidc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// The authorization request has no path-level parameters or declared request headers.
struct StartOidcRequest {
    method: Method,
    path: &'static str,
    query: StartOidcQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StartOidcQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    return_to: Option<String>,
}

struct RedirectResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn request_and_redirect_match_contract() {
    let request = StartOidcRequest {
        method: Method::GET,
        path: "/api/v1/auth/oidc/authorize",
        query: StartOidcQuery {
            return_to: Some("/projects/".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/auth/oidc/authorize");
    assert!(request.body.is_none());

    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(encoded, json!({"return_to": "/projects/"}));
    assert_eq!(
        serde_json::from_value::<StartOidcQuery>(encoded).unwrap(),
        request.query
    );
    let empty = StartOidcQuery { return_to: None };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<StartOidcQuery>(json!({})).unwrap(),
        empty
    );
    assert!(serde_json::from_value::<StartOidcQuery>(json!({"return_to": 42})).is_err());
    assert!(serde_json::from_value::<StartOidcQuery>(json!(null)).is_err());

    let response = RedirectResponse {
        status: StatusCode::FOUND,
        body: None,
    };
    assert_eq!(response.status.as_u16(), 302);
    assert!(response.body.is_none());
}

#[test]
fn problem_fixtures_match_contract() {
    // 401 is a generic unauthorized fixture; this public operation does not list it.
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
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
