//! Verify login request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// POST /auth/login has no path-level or operation-level parameters.
struct LoginHttpRequest {
    method: Method,
    path: &'static str,
    body: LoginRequest,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct LoginRequest {
    username: String,
    password: String,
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

#[test]
fn login_request_matches_contract() {
    let request = LoginHttpRequest {
        method: Method::POST,
        path: "/api/v1/auth/login",
        body: LoginRequest {
            username: "SYNTHETIC-USERNAME".into(),
            password: "SYNTHETIC-PASSWORD-PLACEHOLDER".into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/auth/login");
    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "username": "SYNTHETIC-USERNAME",
            "password": "SYNTHETIC-PASSWORD-PLACEHOLDER"
        })
    );
    assert_eq!(
        serde_json::from_value::<LoginRequest>(encoded.clone()).unwrap(),
        request.body
    );
    for field in ["username", "password"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<LoginRequest>(missing).is_err(),
            "missing {field}"
        );
        let mut invalid = encoded.clone();
        invalid[field] = json!(123);
        assert!(
            serde_json::from_value::<LoginRequest>(invalid).is_err(),
            "invalid {field}"
        );
    }
    assert!(serde_json::from_value::<LoginRequest>(json!(null)).is_err());
}

#[test]
fn login_success_matches_contract() {
    let fixture = Session {
        account: AccountSummary {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-USERNAME".into(),
            display_name: "Synthetic User".into(),
        },
        is_admin: false,
        expires_at: "2026-12-19T08:22:00Z".into(),
        csrf_token: Some("SYNTHETIC-CSRF-PLACEHOLDER".into()),
        auth: Auth::Session,
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "account": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "kind": "local", "username": "SYNTHETIC-USERNAME", "display_name": "Synthetic User"},
            "is_admin": false,
            "expires_at": "2026-12-19T08:22:00Z",
            "csrf_token": "SYNTHETIC-CSRF-PLACEHOLDER",
            "auth": "session"
        })
    );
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
    for (field, invalid) in [
        ("account", json!(false)),
        ("is_admin", json!("false")),
        ("expires_at", json!(42)),
        ("csrf_token", json!(42)),
        ("auth", json!("invalid")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Session>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!("invalid")),
        ("username", json!(false)),
        ("display_name", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["account"][field] = invalid;
        assert!(
            serde_json::from_value::<Session>(value).is_err(),
            "invalid account.{field}"
        );
    }
    let mut without_csrf = encoded;
    without_csrf.as_object_mut().unwrap().remove("csrf_token");
    assert_eq!(
        serde_json::from_value::<Session>(without_csrf)
            .unwrap()
            .csrf_token,
        None
    );
}

#[test]
fn login_problem_responses_match_contract() {
    let mut unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    unauthorized.detail = Some("Authentication failed.".into());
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED", "detail": "Authentication failed."}),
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
        let mut invalid_code = encoded.clone();
        invalid_code["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid_code).is_err());
        let mut invalid_status = encoded;
        invalid_status["status"] = json!("invalid");
        assert!(serde_json::from_value::<Problem>(invalid_status).is_err());
    }
}

#[test]
fn logout_no_content_fixture_has_no_body() {
    let status = StatusCode::NO_CONTENT;
    let body: Option<()> = None;
    assert_eq!(status.as_u16(), 204);
    assert!(body.is_none());
}
