//! Verify listSshKeys request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/me/ssh-keys has no path parameters and no request body. The
// declared query parameters (page_size, page_token, order_by) carry no
// required marker, so the typed mirror keeps all three optional.
struct ListSshKeysRequest {
    method: Method,
    path: &'static str,
    query: ListSshKeysQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListSshKeysQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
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

// SshKeyList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SshKeyList {
    items: Vec<SshKey>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn ssh_key_fixture() -> SshKey {
    SshKey {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "SYNTHETIC-LAPTOP-KEY".into(),
        public_key:
            "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test"
                .into(),
        fingerprint: "SHA256:SYNTHETIC-LAPTOP-PLACEHOLDER".into(),
        key_type: Some("ed25519".into()),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_used_at: Some("2026-12-20T09:30:00Z".into()),
        etag: Some("\"synthetic-laptop-etag\"".into()),
    }
}

fn list_fixture() -> SshKeyList {
    SshKeyList {
        items: vec![
            ssh_key_fixture(),
            SshKey {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                name: "SYNTHETIC-BACKUP-KEY".into(),
                public_key:
                    "ssh-rsa AAAASYNTHETIC-RSA-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test"
                        .into(),
                fingerprint: "SHA256:SYNTHETIC-BACKUP-PLACEHOLDER".into(),
                key_type: None,
                created_at: "2026-12-21T10:00:00Z".into(),
                last_used_at: None,
                etag: None,
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn list_ssh_keys_request_matches_contract() {
    let request = ListSshKeysRequest {
        method: Method::GET,
        path: "/api/v1/me/ssh-keys",
        query: ListSshKeysQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/me/ssh-keys");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc"})
    );
    assert_eq!(
        serde_json::from_value::<ListSshKeysQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListSshKeysQuery>(json!({})).unwrap(),
        ListSshKeysQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListSshKeysQuery>(json!({"page_size": 500})).unwrap(),
        ListSshKeysQuery {
            page_size: Some(500),
            page_token: None,
            order_by: None,
        }
    );
    // Fixture values stay inside the declared page_size bounds (1..=500).
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListSshKeysQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_ssh_keys_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "name": "SYNTHETIC-LAPTOP-KEY",
                "public_key": "ssh-ed25519 AAAASYNTHETIC-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test",
                "fingerprint": "SHA256:SYNTHETIC-LAPTOP-PLACEHOLDER",
                "type": "ed25519",
                "created_at": "2026-12-19T08:22:00Z",
                "last_used_at": "2026-12-20T09:30:00Z",
                "etag": "\"synthetic-laptop-etag\""
            },
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                "name": "SYNTHETIC-BACKUP-KEY",
                "public_key": "ssh-rsa AAAASYNTHETIC-RSA-PUBLIC-KEY-PLACEHOLDER-NOT-A-REAL-KEY synthetic@example.test",
                "fingerprint": "SHA256:SYNTHETIC-BACKUP-PLACEHOLDER",
                "created_at": "2026-12-21T10:00:00Z"
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<SshKeyList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SshKeyList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "public_key", "fingerprint", "created_at"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SshKeyList>(value).is_err(),
            "missing ssh_key.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("3")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SshKeyList>(value).is_err(),
            "invalid {field}"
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
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<SshKeyList>(value).is_err(),
            "invalid ssh_key.{field}"
        );
    }
    // last_used_at is nullable; type and etag are non-nullable optionals.
    let mut nullable = encoded.clone();
    nullable["items"][0]["last_used_at"] = json!(null);
    assert!(serde_json::from_value::<SshKeyList>(nullable).is_ok());
    for (field, invalid) in [("type", json!(null)), ("etag", json!(null))] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<SshKeyList>(value).is_err(),
            "null {field}"
        );
    }

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<SshKeyList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(serde_json::from_value::<SshKeyList>(json!({"items": [], "total_size": 0})).is_ok());
    assert!(serde_json::from_value::<SshKeyList>(json!({"total_size": 0})).is_err());

    // The list carries public material only: each item exposes exactly the
    // declared properties and no serialized value contains secret material.
    let mut keys: Vec<&str> = encoded["items"][0]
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
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["private", "secret", "-----begin"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn list_ssh_keys_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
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
