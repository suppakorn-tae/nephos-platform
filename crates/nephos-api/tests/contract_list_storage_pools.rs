//! Verify listStoragePools request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/admin/storage-pools has no path parameters, headers, or body.
struct ListStoragePoolsRequest {
    method: Method,
    path: &'static str,
    query: ListStoragePoolsQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListStoragePoolsQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present",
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
        deserialize_with = "node_id",
        skip_serializing_if = "Option::is_none"
    )]
    node: Option<String>,
}

fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut parts = value.split(' ');
    let field = parts.next().unwrap_or_default();
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(parts.next(), None | Some("asc" | "desc"))
        || parts.next().is_some()
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn node_id<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<&str> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("node must be a UUID string"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResourceRef {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum PoolState {
    Healthy,
    Warning,
    Blocked,
    Unknown,
}

// Required StoragePool fields and optional fields exercised by this fixture.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StoragePool {
    id: String,
    node: ResourceRef,
    name: String,
    size_bytes: i64,
    used_bytes: i64,
    state: PoolState,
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

const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn list_storage_pools_request_matches_contract() {
    let request = ListStoragePoolsRequest {
        method: Method::GET,
        path: "/api/v1/admin/storage-pools",
        query: ListStoragePoolsQuery {
            page_size: Some(25),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
            node: Some(NODE_ID.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/storage-pools");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 25, "page_token": "next-page", "order_by": "name asc", "node": NODE_ID})
    );
    assert_eq!(
        serde_json::from_value::<ListStoragePoolsQuery>(encoded).unwrap(),
        request.query
    );
    let empty = ListStoragePoolsQuery {
        page_size: None,
        page_token: None,
        order_by: None,
        node: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<ListStoragePoolsQuery>(json!({})).unwrap(),
        empty
    );
    for size in [1, 500] {
        assert_eq!(
            serde_json::from_value::<ListStoragePoolsQuery>(json!({"page_size": size}))
                .unwrap()
                .page_size,
            Some(size)
        );
    }
}

#[test]
fn list_storage_pools_invalid_query_matches_contract() {
    for value in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "25"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": "Name asc"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": ""}),
        json!({"order_by": 42}),
        json!({"order_by": null}),
        json!({"node": "not-a-uuid"}),
        json!({"node": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"}),
        json!({"node": 42}),
        json!({"node": null}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ListStoragePoolsQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
}

#[test]
fn list_storage_pools_success_response_matches_contract() {
    let page = StoragePoolList {
        items: vec![StoragePool {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            node: ResourceRef {
                id: NODE_ID.into(),
                name: "synthetic-node".into(),
            },
            name: "synthetic-pool".into(),
            size_bytes: 1024,
            used_bytes: 256,
            state: PoolState::Healthy,
            etag: Some("\"pool-v1\"".into()),
        }],
        total_size: 2,
        next_page_token: Some("next-page".into()),
    };
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let encoded = serde_json::to_value(&page).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "node": {"id": NODE_ID, "name": "synthetic-node"}, "name": "synthetic-pool", "size_bytes": 1024, "used_bytes": 256, "state": "healthy", "etag": "\"pool-v1\""}], "total_size": 2, "next_page_token": "next-page"})
    );
    assert_eq!(
        serde_json::from_value::<StoragePoolList>(encoded.clone()).unwrap(),
        page
    );
    for field in ["items", "total_size"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<StoragePoolList>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "node", "name", "size_bytes", "used_bytes", "state"] {
        let mut missing = encoded.clone();
        missing["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<StoragePoolList>(missing).is_err(),
            "missing pool {field}"
        );
    }
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["items"][0]["node"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<StoragePoolList>(missing).is_err(),
            "missing node {field}"
        );
    }
    for (field, invalid) in [
        ("state", json!("broken")),
        ("size_bytes", json!("1024")),
        ("used_bytes", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<StoragePoolList>(value).is_err(),
            "invalid pool {field}"
        );
    }
    for value in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let last = serde_json::from_value::<StoragePoolList>(value).unwrap();
        assert!(last.items.is_empty());
        assert_eq!(last.next_page_token, None);
    }
    for value in [
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(serde_json::from_value::<StoragePoolList>(value).is_err());
    }
}

#[test]
fn list_storage_pools_problem_responses_match_contract() {
    for (status, code, kind, title, expected_code) in [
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
    ] {
        let mut fixture = Problem::new(
            format!("https://nephos.dev/problems/{kind}"),
            title,
            status,
            code,
        );
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": format!("https://nephos.dev/problems/{kind}"), "title": title, "status": status.as_u16(), "code": expected_code});
        if status == StatusCode::TOO_MANY_REQUESTS {
            expected["retry_after_s"] = json!(30);
        }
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
