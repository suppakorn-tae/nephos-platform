//! Verify getSshKey request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /me/ssh-keys/{key} carries the required KeyId path parameter (uuid) and an optional If-None-Match header.
struct GetSshKeyRequest {
    method: Method,
    key_id: String,
    headers: GetSshKeyHeaders,
    body: Option<()>,
}

impl GetSshKeyRequest {
    fn path(&self) -> String {
        format!("/api/v1/me/ssh-keys/{}", self.key_id)
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetSshKeyHeaders {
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

// KeyId is declared as a uuid path parameter in the contract.
fn is_uuid(value: &str) -> bool {
    let parts: Vec<&str> = value.split('-').collect();
    parts.len() == 5
        && parts
            .iter()
            .zip([8usize, 4, 4, 4, 12])
            .all(|(part, len)| part.len() == len && part.chars().all(|c| c.is_ascii_hexdigit()))
}

// SshKey carries only the public half of the key; the contract exposes no private key material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SshKey {
    id: String,
    name: String,
    public_key: String,
    fingerprint: String,
    #[serde(
        rename = "type",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    key_type: Option<String>,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_used_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn ssh_key() -> SshKey {
    SshKey {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "example-laptop".into(),
        public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleFixtureKeyMaterialNotReal example@example.test".into(),
        fingerprint: "SHA256:q3VtJk9Xk0vS1nA7bC2dE8fGhIjK4lMnO5pQrStUvWx".into(),
        key_type: Some("ed25519".into()),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_used_at: Some("2026-12-19T09:00:00Z".into()),
        etag: Some("\"ssh-key-0193e0a4\"".into()),
    }
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetSshKeyRequest {
        method: Method::GET,
        key_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        headers: GetSshKeyHeaders {
            if_none_match: Some("\"ssh-key-0193e0a4\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert!(is_uuid(&request.key_id));
    assert!(!is_uuid("not-a-uuid"));
    assert_eq!(
        request.path(),
        "/api/v1/me/ssh-keys/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"ssh-key-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<GetSshKeyHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetSshKeyHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetSshKeyHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetSshKeyHeaders>(json!({"If-None-Match": null})).is_err());

    let fixture = ssh_key();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "example-laptop",
            "public_key": "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleFixtureKeyMaterialNotReal example@example.test",
            "fingerprint": "SHA256:q3VtJk9Xk0vS1nA7bC2dE8fGhIjK4lMnO5pQrStUvWx",
            "type": "ed25519",
            "created_at": "2026-12-19T08:22:00Z",
            "last_used_at": "2026-12-19T09:00:00Z",
            "etag": "\"ssh-key-0193e0a4\""
        })
    );
    assert_eq!(
        serde_json::from_value::<SshKey>(encoded.clone()).unwrap(),
        fixture
    );

    // Required fields: id, name, public_key, fingerprint, created_at.
    for field in ["id", "name", "public_key", "fingerprint", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SshKey>(missing).is_err(),
            "missing {field}"
        );
    }
    // Optional fields: type, last_used_at, etag. Only the required fields form a valid representation.
    let mut minimal = ssh_key();
    minimal.key_type = None;
    minimal.last_used_at = None;
    minimal.etag = None;
    let mut minimal_expected = encoded.clone();
    for field in ["type", "last_used_at", "etag"] {
        minimal_expected.as_object_mut().unwrap().remove(field);
    }
    assert_eq!(serde_json::to_value(&minimal).unwrap(), minimal_expected);
    assert_eq!(
        serde_json::from_value::<SshKey>(minimal_expected).unwrap(),
        minimal
    );
    // last_used_at is string|null, so null is a valid value.
    let mut nullable = encoded.clone();
    nullable["last_used_at"] = json!(null);
    assert!(serde_json::from_value::<SshKey>(nullable).is_ok());
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(true)),
        ("public_key", json!(false)),
        ("fingerprint", json!(42)),
        ("type", json!(42)),
        ("created_at", json!(false)),
        ("last_used_at", json!(42)),
        ("etag", json!(true)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SshKey>(value).is_err(),
            "invalid {field}"
        );
    }
    // Non-nullable properties also reject null.
    for field in ["type", "etag"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<SshKey>(value).is_err(),
            "null {field}"
        );
    }
    // No private key material: the response carries exactly the contract fields.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        [
            "created_at",
            "etag",
            "fingerprint",
            "id",
            "last_used_at",
            "name",
            "public_key",
            "type"
        ]
    );
    assert!(!encoded.to_string().to_ascii_lowercase().contains("private"));

    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    let not_modified_body: Option<()> = None;
    assert!(not_modified_body.is_none());
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
}

#[test]
fn problem_responses_match_contract() {
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // NOT_FOUND also covers resources the caller may not see, so ids don't leak (T12).
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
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
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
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
