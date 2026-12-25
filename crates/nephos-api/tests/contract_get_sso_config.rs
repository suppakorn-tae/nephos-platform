//! Verify getSsoConfig request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/sign-in has no path parameters, query parameters, or request body.
struct GetSsoConfigRequest {
    method: Method,
    path: &'static str,
    headers: GetSsoConfigHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetSsoConfigHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// client_secret is write-only and therefore absent from the response fixture.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoConfig {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    issuer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    client_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    client_secret_set: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    button_label: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetSsoConfigRequest {
        method: Method::GET,
        path: "/api/v1/admin/sign-in",
        headers: GetSsoConfigHeaders {
            if_none_match: Some("\"sso-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/sign-in");
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"sso-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetSsoConfigHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetSsoConfigHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetSsoConfigHeaders>(json!({"If-None-Match": 42})).is_err());

    assert!(serde_json::from_value::<GetSsoConfigHeaders>(json!({"If-None-Match": null})).is_err());

    let fixture = SsoConfig {
        enabled: Some(true),
        issuer: Some("https://identity.example.test".into()),
        client_id: Some("example-client".into()),
        client_secret_set: Some(true),
        button_label: Some("Example SSO".into()),
        etag: Some("\"sso-v1\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "enabled": true,
            "issuer": "https://identity.example.test",
            "client_id": "example-client",
            "client_secret_set": true,
            "button_label": "Example SSO",
            "etag": "\"sso-v1\""
        })
    );
    assert_eq!(
        serde_json::from_value::<SsoConfig>(encoded.clone()).unwrap(),
        fixture
    );
    // No SsoConfig properties are required; nullable string properties also accept null.
    assert!(serde_json::from_value::<SsoConfig>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<SsoConfig>(
            json!({"issuer": null, "client_id": null, "button_label": null})
        )
        .is_ok()
    );
    for (field, invalid) in [
        ("enabled", json!("true")),
        ("issuer", json!(42)),
        ("client_id", json!(false)),
        ("client_secret_set", json!("true")),
        ("button_label", json!(42)),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SsoConfig>(value).is_err(),
            "invalid {field}"
        );
    }
    for field in ["enabled", "client_secret_set", "etag"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<SsoConfig>(value).is_err(),
            "null {field}"
        );
    }
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let not_modified_body: Option<()> = None;
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    assert!(not_modified_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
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
