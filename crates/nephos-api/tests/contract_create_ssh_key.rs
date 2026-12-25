//! Verify createSshKey request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// POST /me/ssh-keys has no path parameters. The Idempotency-Key header is
// declared without a required marker, so the typed mirror keeps it optional.
struct CreateSshKeyRequest {
    method: Method,
    path: &'static str,
    headers: CreateSshKeyHeaders,
    body: SshKeyCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateSshKeyHeaders {
    // The contract describes the value as a client-made unique key (UUID);
    // the fixture uses an obviously synthetic placeholder.
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// Both SshKeyCreate properties are required; the schema declares no
// optional or additional properties.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SshKeyCreate {
    name: String,
    public_key: String,
}

// id, name, public_key, fingerprint and created_at are required. type and
// etag are optional non-nullable strings; last_used_at is a nullable string.
// The schema carries no private or secret material.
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

#[test]
fn create_ssh_key_request_matches_contract() {
    let request = CreateSshKeyRequest {
        method: Method::POST,
        path: "/api/v1/me/ssh-keys",
        headers: CreateSshKeyHeaders {
            idempotency_key: Some("SYNTHETIC-IDEMPOTENCY-KEY".into()),
        },
        body: SshKeyCreate {
            name: "SYNTHETIC-TABLET-KEY".into(),
            public_key:
                "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test"
                    .into(),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/me/ssh-keys");

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "SYNTHETIC-IDEMPOTENCY-KEY"})
    );
    assert_eq!(
        serde_json::from_value::<CreateSshKeyHeaders>(headers).unwrap(),
        request.headers
    );
    // The header is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(CreateSshKeyHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<CreateSshKeyHeaders>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<CreateSshKeyHeaders>(json!({"Idempotency-Key": null})).is_err()
    );
    assert!(serde_json::from_value::<CreateSshKeyHeaders>(json!({"Idempotency-Key": 42})).is_err());

    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "name": "SYNTHETIC-TABLET-KEY",
            "public_key": "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test"
        })
    );
    assert_eq!(
        serde_json::from_value::<SshKeyCreate>(encoded.clone()).unwrap(),
        request.body
    );
    for field in ["name", "public_key"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SshKeyCreate>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("name", json!(42)),
        ("name", json!(false)),
        ("public_key", json!(42)),
        ("public_key", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SshKeyCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    assert!(serde_json::from_value::<SshKeyCreate>(json!(null)).is_err());
}

#[test]
fn create_ssh_key_success_matches_contract() {
    // The 201 response also declares Location and ETag headers.
    let fixture = SshKey {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "SYNTHETIC-TABLET-KEY".into(),
        public_key:
            "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test"
                .into(),
        fingerprint: "SHA256:SYNTHETIC-PUBLIC-KEY-PLACEHOLDER".into(),
        key_type: Some("ed25519".into()),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_used_at: None,
        etag: Some("\"synthetic-key-etag\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "SYNTHETIC-TABLET-KEY",
            "public_key": "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test",
            "fingerprint": "SHA256:SYNTHETIC-PUBLIC-KEY-PLACEHOLDER",
            "type": "ed25519",
            "created_at": "2026-12-19T08:22:00Z",
            "etag": "\"synthetic-key-etag\""
        })
    );
    assert_eq!(
        serde_json::from_value::<SshKey>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::CREATED.as_u16(), 201);

    for field in ["id", "name", "public_key", "fingerprint", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SshKey>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("public_key", json!(42)),
        ("fingerprint", json!(false)),
        ("type", json!(42)),
        ("created_at", json!(42)),
        ("last_used_at", json!(42)),
        ("etag", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SshKey>(value).is_err(),
            "invalid {field}"
        );
    }
    // type and etag are non-nullable optionals; last_used_at is nullable.
    assert!(
        serde_json::from_value::<SshKey>(json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "SYNTHETIC-TABLET-KEY",
            "public_key": "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test",
            "fingerprint": "SHA256:SYNTHETIC-PUBLIC-KEY-PLACEHOLDER",
            "created_at": "2026-12-19T08:22:00Z",
            "last_used_at": null
        }))
        .is_ok()
    );
    for (field, invalid) in [("type", json!(null)), ("etag", json!(null))] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SshKey>(value).is_err(),
            "null {field}"
        );
    }

    // The response carries public material only: the typed mirror has no
    // private-key field, the fixture emits exactly the declared properties,
    // and no serialized value contains secret material.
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
            "name",
            "public_key",
            "type"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["private", "secret", "-----begin"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn create_ssh_key_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 409: duplicate key. The Conflict response also allows ALREADY_EXISTS;
    // the contract's idempotency wording and the task text use CONFLICT.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("An SSH key with this public key is already registered.".into());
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
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "CONFLICT", "detail": "An SSH key with this public key is already registered."}),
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
