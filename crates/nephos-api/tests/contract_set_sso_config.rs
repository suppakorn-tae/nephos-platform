//! Verify setSsoConfig request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The operation has no path or query parameters. Its resolved IfMatch parameter
// is optional, despite the task plan describing the header as required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Headers {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Request {
    headers: Headers,
    body: SsoConfigRequest,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoConfigRequest {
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
    client_secret: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    button_label: Option<String>,
}

// Read-only fields belong to the response; the write-only secret does not.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SsoConfigResponse {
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
    let method = Method::PUT;
    let path = "/api/v1/admin/sign-in";
    assert_eq!(method, Method::PUT);
    assert_eq!(path, "/api/v1/admin/sign-in");
    let request = Request {
        headers: Headers {
            if_match: Some("\"sso-v1\"".into()),
        },
        body: SsoConfigRequest {
            enabled: Some(true),
            issuer: Some("https://identity.example.test".into()),
            client_id: Some("synthetic-client".into()),
            client_secret: Some("NOT-A-REAL-SECRET".into()),
            button_label: Some("Example SSO".into()),
        },
    };
    let encoded = serde_json::to_value(&request).unwrap();
    assert_eq!(
        encoded,
        json!({"headers": {"If-Match": "\"sso-v1\""}, "body": {
            "enabled": true, "issuer": "https://identity.example.test", "client_id": "synthetic-client",
            "client_secret": "NOT-A-REAL-SECRET", "button_label": "Example SSO"
        }})
    );
    assert_eq!(
        serde_json::from_value::<Request>(encoded.clone()).unwrap(),
        request
    );
    let mut unconditional = encoded.clone();
    unconditional["headers"] = json!({});
    let parsed = serde_json::from_value::<Request>(unconditional.clone()).unwrap();
    assert_eq!(serde_json::to_value(parsed).unwrap(), unconditional);
    assert!(serde_json::from_value::<Request>(json!({"headers": {}})).is_err());
    assert!(serde_json::from_value::<Request>(json!({"headers": {}, "body": null})).is_err());
    assert!(serde_json::from_value::<SsoConfigRequest>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<SsoConfigRequest>(
            json!({"issuer": null, "client_id": null, "button_label": null})
        )
        .is_ok()
    );
    for (field, invalid) in [
        ("enabled", json!("true")),
        ("issuer", json!(42)),
        ("client_id", json!(false)),
        ("client_secret", json!(null)),
        ("button_label", json!(42)),
    ] {
        let mut value = encoded["body"].clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SsoConfigRequest>(value).is_err(),
            "invalid {field}"
        );
    }
    for invalid in [json!(null), json!(42)] {
        assert!(serde_json::from_value::<Headers>(json!({"If-Match": invalid})).is_err());
    }
    assert!(serde_json::from_value::<SsoConfigRequest>(json!({"enabled": null})).is_err());

    let response = SsoConfigResponse {
        enabled: Some(true),
        issuer: Some("https://identity.example.test".into()),
        client_id: Some("synthetic-client".into()),
        client_secret_set: Some(true),
        button_label: Some("Example SSO".into()),
        etag: Some("\"sso-v2\"".into()),
    };
    let encoded = serde_json::to_value(&response).unwrap();
    assert_eq!(
        encoded,
        json!({"enabled": true, "issuer": "https://identity.example.test", "client_id": "synthetic-client", "client_secret_set": true, "button_label": "Example SSO", "etag": "\"sso-v2\""})
    );
    assert!(encoded.get("client_secret").is_none());
    assert_eq!(
        serde_json::from_value::<SsoConfigResponse>(encoded.clone()).unwrap(),
        response
    );
    assert!(serde_json::from_value::<SsoConfigResponse>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<SsoConfigResponse>(
            json!({"issuer": null, "client_id": null, "button_label": null})
        )
        .is_ok()
    );
    for (field, invalid) in [
        ("enabled", json!(null)),
        ("issuer", json!(42)),
        ("client_id", json!(false)),
        ("client_secret_set", json!("true")),
        ("button_label", json!(42)),
        ("etag", json!(null)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SsoConfigResponse>(value).is_err(),
            "invalid {field}"
        );
    }
    assert_eq!(StatusCode::OK.as_u16(), 200);
}

#[test]
fn problem_responses_match_contract() {
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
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
            forbidden,
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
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
        let mut invalid = encoded.clone();
        invalid["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid).is_err());
        let mut invalid = encoded;
        invalid["status"] = json!("invalid");
        assert!(serde_json::from_value::<Problem>(invalid).is_err());
    }
}
