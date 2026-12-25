//! Verify getSession request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

// GET /auth/session has no path-level or operation-level parameters or request body.
struct GetSessionRequest {
    method: Method,
    path: &'static str,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AccountSummary {
    id: String,
    kind: AccountKind,
    username: String,
    display_name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Auth {
    Session,
    Token,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Session {
    account: AccountSummary,
    is_admin: bool,
    expires_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    csrf_token: Option<String>,
    auth: Auth,
}

fn session() -> Session {
    Session {
        account: AccountSummary {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: AccountKind::Local,
            username: "example-user".into(),
            display_name: "Example User".into(),
        },
        is_admin: false,
        expires_at: "2026-12-19T08:22:00Z".into(),
        csrf_token: None,
        auth: Auth::Session,
    }
}

fn unauthenticated() -> Problem {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    problem.detail = Some("Authentication failed.".into());
    problem
}

#[test]
fn get_session_request_and_success_response_match_contract() {
    let request = GetSessionRequest {
        method: Method::GET,
        path: "/api/v1/auth/session",
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/auth/session");
    assert!(request.body.is_none());

    let fixture = session();
    let expected = json!({
        "account": {
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "example-user",
            "display_name": "Example User"
        },
        "is_admin": false,
        "expires_at": "2026-12-19T08:22:00Z",
        "auth": "session"
    });
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(
        serde_json::from_value::<Session>(encoded.clone()).unwrap(),
        fixture
    );

    for field in ["account", "is_admin", "expires_at", "auth"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Session>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "kind", "username", "display_name"] {
        let mut missing = encoded.clone();
        missing["account"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Session>(missing).is_err(),
            "missing account.{field}"
        );
    }
    for (field, invalid) in [("auth", "invalid"), ("account.kind", "invalid")] {
        let mut value = encoded.clone();
        if field == "auth" {
            value["auth"] = json!(invalid);
        } else {
            value["account"]["kind"] = json!(invalid);
        }
        assert!(serde_json::from_value::<Session>(value).is_err());
    }
}

#[test]
fn get_session_problem_responses_match_contract() {
    let unauthorized = unauthenticated();
    let expected = json!({
        "type": "https://nephos.dev/problems/unauthenticated",
        "title": "Unauthenticated",
        "status": 401,
        "code": "UNAUTHENTICATED",
        "detail": "Authentication failed."
    });
    let encoded = serde_json::to_value(&unauthorized).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(
        serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
        unauthorized
    );

    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let rate_limited_json = serde_json::to_value(&rate_limited).unwrap();
    assert_eq!(
        rate_limited_json,
        json!({
            "type": "https://nephos.dev/problems/rate-limited",
            "title": "Rate Limited",
            "status": 429,
            "code": "RATE_LIMITED",
            "retry_after_s": 30
        })
    );
    assert_eq!(
        serde_json::from_value::<Problem>(rate_limited_json.clone()).unwrap(),
        rate_limited
    );

    for fixture in [encoded, rate_limited_json] {
        for field in ["type", "title", "status", "code"] {
            let mut missing: Value = fixture.clone();
            missing.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(missing).is_err(),
                "missing {field}"
            );
        }
    }

    // Login contract: "Wrong username or password both return 401 with the same message (G2)."
    // These are fixture expectations; they do not exercise a login handler.
    let unknown_user = unauthenticated();
    let wrong_password = unauthenticated();
    assert_eq!(unknown_user.status, StatusCode::UNAUTHORIZED);
    assert_eq!(wrong_password.status, StatusCode::UNAUTHORIZED);
    assert_eq!(unknown_user.detail, wrong_password.detail);
}
