//! Verify updateStoragePool request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const POOL_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolPath {
    #[serde(deserialize_with = "uuid")]
    pool: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected UUID"));
    }
    Ok(value)
}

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

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

// Nested options preserve the distinction between omission and an explicit null.
#[derive(Debug, PartialEq, Serialize)]
struct StoragePoolUpdate {
    #[serde(skip_serializing_if = "Option::is_none")]
    warn_pct: Option<Option<i64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    block_pct: Option<Option<i64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_overcommit: Option<Option<f64>>,
}

impl<'de> Deserialize<'de> for StoragePoolUpdate {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Fields {
            #[serde(default, deserialize_with = "percentage")]
            warn_pct: Option<Option<i64>>,
            #[serde(default, deserialize_with = "percentage")]
            block_pct: Option<Option<i64>>,
            #[serde(default, deserialize_with = "ratio")]
            disk_overcommit: Option<Option<f64>>,
        }
        let value = serde_json::Value::deserialize(deserializer)?;
        if !value.is_object() {
            return Err(D::Error::custom("expected an object"));
        }
        let fields: Fields = serde_json::from_value(value).map_err(D::Error::custom)?;
        Ok(Self {
            warn_pct: fields.warn_pct,
            block_pct: fields.block_pct,
            disk_overcommit: fields.disk_overcommit,
        })
    }
}

fn percentage<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Option<i64>>, D::Error> {
    let value = Option::<i64>::deserialize(deserializer)?;
    if value.is_some_and(|number| !(1..=100).contains(&number)) {
        return Err(D::Error::custom("percentage must be between 1 and 100"));
    }
    Ok(Some(value))
}

fn ratio<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Option<f64>>, D::Error> {
    let value = Option::<f64>::deserialize(deserializer)?;
    if value.is_some_and(|number| number < 1.0) {
        return Err(D::Error::custom("disk overcommit must be at least 1"));
    }
    Ok(Some(value))
}

struct UpdateRequest {
    method: Method,
    path: String,
    headers: Headers,
    content_type: &'static str,
    body: StoragePoolUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum PoolState {
    Healthy,
    Warning,
    Blocked,
    Unknown,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StoragePool {
    #[serde(deserialize_with = "uuid")]
    id: String,
    node: Ref,
    name: String,
    size_bytes: i64,
    used_bytes: i64,
    state: PoolState,
    warn_pct: Option<i64>,
    block_pct: Option<i64>,
    disk_overcommit: Option<f64>,
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let path = PoolPath {
        pool: POOL_ID.into(),
    };
    let request = UpdateRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/storage-pools/{POOL_ID}"),
        headers: Headers {
            if_match: Some("\"pool-v1\"".into()),
        },
        content_type: "application/merge-patch+json",
        body: StoragePoolUpdate {
            warn_pct: Some(Some(75)),
            block_pct: Some(Some(90)),
            disk_overcommit: Some(Some(1.5)),
        },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/storage-pools/{}", path.pool)
    );
    assert_eq!(request.content_type, "application/merge-patch+json");
    assert_eq!(
        serde_json::to_value(&path).unwrap(),
        json!({"pool": POOL_ID})
    );
    assert_eq!(
        serde_json::to_value(&request.headers).unwrap(),
        json!({"If-Match": "\"pool-v1\""})
    );
    assert_eq!(
        serde_json::from_value::<Headers>(json!({"If-Match": "\"pool-v1\""})).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"warn_pct": 75, "block_pct": 90, "disk_overcommit": 1.5})
    );
    assert_eq!(
        serde_json::from_value::<StoragePoolUpdate>(body).unwrap(),
        request.body
    );
}

#[test]
fn path_and_headers_reject_invalid_values() {
    assert_eq!(
        serde_json::from_value::<PoolPath>(json!({"pool": POOL_ID}))
            .unwrap()
            .pool,
        POOL_ID
    );
    for invalid in [
        json!({}),
        json!({"pool": "bad"}),
        json!({"pool": 42}),
        json!({"pool": null}),
    ] {
        assert!(serde_json::from_value::<PoolPath>(invalid).is_err());
    }
    let absent: Headers = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(absent).unwrap(), json!({}));
    for invalid in [json!({"If-Match": null}), json!({"If-Match": 42})] {
        assert!(serde_json::from_value::<Headers>(invalid).is_err());
    }
}

#[test]
fn merge_patch_validates_fields_and_preserves_null() {
    for value in [
        json!({}),
        json!({"warn_pct": 1, "block_pct": 100, "disk_overcommit": 1}),
        json!({"warn_pct": null, "block_pct": null, "disk_overcommit": null}),
    ] {
        let patch: StoragePoolUpdate = serde_json::from_value(value.clone()).unwrap();
        // JSON numbers may serialize with a decimal point for the ratio.
        assert_eq!(
            serde_json::from_value::<StoragePoolUpdate>(serde_json::to_value(patch).unwrap())
                .unwrap(),
            serde_json::from_value::<StoragePoolUpdate>(value).unwrap()
        );
    }
    for field in ["warn_pct", "block_pct"] {
        for invalid in [json!(0), json!(101), json!(1.5), json!("75"), json!(true)] {
            assert!(serde_json::from_value::<StoragePoolUpdate>(json!({field: invalid})).is_err());
        }
    }
    for invalid in [json!(0.9), json!("1.5"), json!(false)] {
        assert!(
            serde_json::from_value::<StoragePoolUpdate>(json!({"disk_overcommit": invalid}))
                .is_err()
        );
    }
    for invalid in [json!(null), json!([]), json!({"other": 1})] {
        assert!(serde_json::from_value::<StoragePoolUpdate>(invalid).is_err());
    }
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"id": POOL_ID, "node": {"id": POOL_ID, "name": "node-a"}, "name": "pool-a", "size_bytes": 1000, "used_bytes": 600, "state": "healthy", "warn_pct": 75, "block_pct": 90, "disk_overcommit": 1.5, "etag": "\"pool-v2\""});
    let pool: StoragePool = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(&pool).unwrap(), body);
    let etag_header = "\"pool-v2\"";
    assert_eq!(pool.etag.as_deref(), Some(etag_header));
    for field in ["id", "node", "name", "size_bytes", "used_bytes", "state"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<StoragePool>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut invalid = body;
    invalid["state"] = json!("offline");
    assert!(serde_json::from_value::<StoragePool>(invalid).is_err());
}

#[test]
fn problem_responses_match_contract() {
    for (status, code, slug, title, code_text) in [
        (
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            StatusCode::CONFLICT,
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
        ),
        (
            StatusCode::PRECONDITION_FAILED,
            ErrorCode::PreconditionFailed,
            "precondition-failed",
            "Precondition Failed",
            "PRECONDITION_FAILED",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text})
        );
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
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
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
