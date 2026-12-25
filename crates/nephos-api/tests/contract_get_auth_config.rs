//! Verify getAuthConfig request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// GET /auth/config has no path-level or operation-level parameters or body.
struct GetAuthConfigRequest {
    method: Method,
    path: &'static str,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AuthConfig {
    cluster_name: String,
    sso: SsoConfig,
    nephos_version: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoConfig {
    enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    button_label: Option<String>,
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetAuthConfigRequest {
        method: Method::GET,
        path: "/api/v1/auth/config",
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/auth/config");
    assert!(request.body.is_none());

    let fixture = AuthConfig {
        cluster_name: "example-cluster".into(),
        sso: SsoConfig {
            enabled: true,
            button_label: Some("Example SSO".into()),
        },
        nephos_version: "0.2.0".into(),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "cluster_name": "example-cluster",
            "sso": {"enabled": true, "button_label": "Example SSO"},
            "nephos_version": "0.2.0"
        })
    );
    assert_eq!(
        serde_json::from_value::<AuthConfig>(encoded.clone()).unwrap(),
        fixture
    );

    for field in ["cluster_name", "sso", "nephos_version"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AuthConfig>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut missing_enabled = encoded.clone();
    missing_enabled["sso"]
        .as_object_mut()
        .unwrap()
        .remove("enabled");
    assert!(serde_json::from_value::<AuthConfig>(missing_enabled).is_err());

    for (field, invalid) in [
        ("cluster_name", json!(false)),
        ("sso", json!("enabled")),
        ("nephos_version", json!(2)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AuthConfig>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [("enabled", json!("true")), ("button_label", json!(42))] {
        let mut value = encoded.clone();
        value["sso"][field] = invalid;
        assert!(
            serde_json::from_value::<AuthConfig>(value).is_err(),
            "invalid sso.{field}"
        );
    }
    let mut nullable = encoded.clone();
    nullable["sso"]["button_label"] = serde_json::Value::Null;
    assert_eq!(
        serde_json::from_value::<AuthConfig>(nullable)
            .unwrap()
            .sso
            .button_label,
        None
    );
    let mut omitted = encoded;
    omitted["sso"]
        .as_object_mut()
        .unwrap()
        .remove("button_label");
    assert_eq!(
        serde_json::from_value::<AuthConfig>(omitted)
            .unwrap()
            .sso
            .button_label,
        None
    );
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
        let mut invalid_code = encoded.clone();
        invalid_code["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid_code).is_err());
        let mut invalid_status = encoded;
        invalid_status["status"] = json!("invalid");
        assert!(serde_json::from_value::<Problem>(invalid_status).is_err());
    }
}
