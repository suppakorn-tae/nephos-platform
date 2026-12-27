//! Verify listPoolsSummary request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// The operation has no path parameters, request body, or conditional header.
struct ListPoolsRequest {
    method: Method,
    path: &'static str,
    query: PoolQuery,
    body: Option<()>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u16>, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let field = value
        .strip_suffix(" asc")
        .or_else(|| value.strip_suffix(" desc"))
        .unwrap_or(&value);
    if field.is_empty() || !field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn is_uuid(value: &str) -> bool {
    let groups: Vec<_> = value.split('-').collect();
    groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

fn node_filter<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !is_uuid(&value) {
        return Err(D::Error::custom("node must be a UUID"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    page_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "order_by",
        skip_serializing_if = "Option::is_none"
    )]
    order_by: Option<String>,
    #[serde(
        default,
        deserialize_with = "node_filter",
        skip_serializing_if = "Option::is_none"
    )]
    node: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolRef {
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
    id: String,
    node: PoolRef,
    name: String,
    size_bytes: i64,
    used_bytes: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    promised_bytes: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    usage: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    warn_pct: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    block_pct: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    effective_disk_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_limit_gib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    free_disk_gib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    effective_warn_pct: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    effective_block_pct: Option<i64>,
    state: PoolState,
    #[serde(skip_serializing_if = "Option::is_none")]
    reported_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StoragePoolList {
    items: Vec<StoragePool>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = ListPoolsRequest {
        method: Method::GET,
        path: "/api/v1/storage-pools",
        query: PoolQuery {
            page_size: Some(50),
            page_token: Some("opaque-next-page".into()),
            order_by: Some("name asc".into()),
            node: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/storage-pools");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "opaque-next-page", "order_by": "name asc", "node": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"})
    );
    assert_eq!(
        serde_json::from_value::<PoolQuery>(encoded).unwrap(),
        request.query
    );
    let empty: PoolQuery = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
}

#[test]
fn query_constraints_match_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<PoolQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "created_at desc", "name asc"] {
        assert!(serde_json::from_value::<PoolQuery>(json!({"order_by": order})).is_ok());
    }
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": ""}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name ASC"}),
        json!({"order_by": "name desc extra"}),
        json!({"order_by": null}),
        json!({"node": "not-a-uuid"}),
        json!({"node": 42}),
        json!({"node": null}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<PoolQuery>(invalid.clone()).is_err(),
            "invalid query {invalid}"
        );
    }
}

#[test]
fn success_page_matches_contract() {
    let body = json!({
        "items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "node-a"}, "name": "pool-a", "size_bytes": 1024, "used_bytes": 256, "promised_bytes": 128, "usage": 0.25, "warn_pct": 70, "block_pct": 90, "disk_overcommit": 1.5, "effective_disk_overcommit": 1.5, "disk_limit_gib": 10, "free_disk_gib": 5, "effective_warn_pct": 70, "effective_block_pct": 90, "state": "healthy", "reported_at": "2026-12-19T08:22:00Z", "etag": "\"pool-v1\""}],
        "total_size": 2, "next_page_token": "opaque-next-page"
    });
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let page: StoragePoolList = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(page).unwrap(), body);
    for token in [json!(null), json!("next")] {
        let mut value = body.clone();
        value["next_page_token"] = token;
        assert!(serde_json::from_value::<StoragePoolList>(value).is_ok());
    }
    let mut last = body.clone();
    last.as_object_mut().unwrap().remove("next_page_token");
    assert!(serde_json::from_value::<StoragePoolList>(last).is_ok());
    for field in ["items", "total_size"] {
        let mut value = body.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<StoragePoolList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "node", "name", "size_bytes", "used_bytes", "state"] {
        let mut value = body.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<StoragePoolList>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("2")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = body.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<StoragePoolList>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut invalid = body;
    invalid["items"][0]["state"] = json!("offline");
    assert!(serde_json::from_value::<StoragePoolList>(invalid).is_err());
}

#[test]
fn problem_responses_match_contract() {
    let cases = [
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
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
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
    ];
    for (status, code, slug, title, code_text) in cases {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&problem_type, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
        if status == StatusCode::TOO_MANY_REQUESTS {
            expected["retry_after_s"] = json!(30);
        }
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
