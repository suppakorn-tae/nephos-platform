//! Verify deleteSshKey request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/me/ssh-keys/{key} carries the SSH key id as a required UUID
// path parameter and an optional If-Match header. It has no request body and
// its role floor is self (x-min-role).
struct DeleteSshKeyRequest {
    method: Method,
    path: String,
    headers: DeleteSshKeyHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSshKeyHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The KeyId path parameter is a string in uuid format
// (components/parameters/KeyId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct KeyId(String);

impl Serialize for KeyId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for KeyId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("key must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"key": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSshKeyPath {
    key: KeyId,
}

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

// The contract's synthetic example for the KeyId parameter.
const KEY_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn delete_ssh_key_request_matches_contract() {
    let path_params = DeleteSshKeyPath {
        key: KeyId(KEY_EXAMPLE.into()),
    };
    let request = DeleteSshKeyRequest {
        method: Method::DELETE,
        path: format!("/api/v1/me/ssh-keys/{KEY_EXAMPLE}"),
        headers: DeleteSshKeyHeaders {
            if_match: Some("\"ssh-key-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/me/ssh-keys/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed key parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.key.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"ssh-key-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteSshKeyHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(DeleteSshKeyHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<DeleteSshKeyHeaders>(json!({"If-Match": 42})).is_err());
    assert!(serde_json::from_value::<DeleteSshKeyHeaders>(json!({"If-Match": null})).is_err());
}

#[test]
fn delete_ssh_key_path_parameter_matches_contract() {
    let path_params = DeleteSshKeyPath {
        key: KeyId(KEY_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"key": KEY_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<DeleteSshKeyPath>(encoded.clone()).unwrap(),
        path_params
    );
    // key is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("key");
    assert!(serde_json::from_value::<DeleteSshKeyPath>(missing).is_err());
    // Only a UUID string is a valid key id; wrong types and malformed ids fail.
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["key"] = invalid.clone();
        assert!(
            serde_json::from_value::<DeleteSshKeyPath>(value).is_err(),
            "invalid key {invalid}"
        );
    }
    assert!(serde_json::from_value::<DeleteSshKeyPath>(json!(null)).is_err());
}

#[test]
fn delete_ssh_key_success_response_matches_contract() {
    // 204 No Content: the operation returns no body on success.
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn delete_ssh_key_problem_responses_match_contract() {
    // Without a valid session the delete is unauthorized; a key that does not
    // exist or is not visible to the caller is not found; the operation is
    // rate limited.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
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
            json!({
                "type": "https://nephos.dev/problems/unauthenticated",
                "title": "Unauthenticated",
                "status": 401,
                "code": "UNAUTHENTICATED"
            }),
        ),
        (
            not_found,
            json!({
                "type": "https://nephos.dev/problems/not-found",
                "title": "Not Found",
                "status": 404,
                "code": "NOT_FOUND"
            }),
        ),
        (
            rate_limited,
            json!({
                "type": "https://nephos.dev/problems/rate-limited",
                "title": "Rate Limited",
                "status": 429,
                "code": "RATE_LIMITED",
                "retry_after_s": 30
            }),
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
            ("status", json!("404")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }

    // retry_after_s is optional but must be an integer when present.
    let invalid_retry_after = json!({
        "type": "https://nephos.dev/problems/rate-limited",
        "title": "Rate Limited",
        "status": 429,
        "code": "RATE_LIMITED",
        "retry_after_s": "30"
    });
    assert!(serde_json::from_value::<Problem>(invalid_retry_after).is_err());
}
