//! Verify listAdminImages request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/images has no path parameters, declared request headers, or body.
struct ListAdminImagesRequest {
    method: Method,
    path: &'static str,
    query: ListAdminImagesQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListAdminImagesQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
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
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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
    let valid_field = !field.is_empty()
        && field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_');
    let valid_direction = matches!(parts.next(), None | Some("asc" | "desc"));
    if !valid_field || !valid_direction || parts.next().is_some() {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn sha256<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = Option::<String>::deserialize(deserializer)?;
    if let Some(hash) = &value
        && (hash.len() != 64
            || !hash
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)))
    {
        return Err(D::Error::custom("invalid sha256"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ImageLocation {
    Nas,
    Node,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ImageState {
    Uploading,
    Copying,
    Ready,
    Failed,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeUsage {
    node: Ref,
    orbs: u64,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminImage {
    id: String,
    name: String,
    location: ImageLocation,
    size_bytes: i64,
    state: ImageState,
    enabled: bool,
    uploaded_at: String,
    linked_orbs: u64,
    usage_by_node: Vec<NodeUsage>,
    original_available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    release_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "sha256",
        skip_serializing_if = "Option::is_none"
    )]
    sha256: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    family: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    default_user: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    node: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress_pct: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    spark_ready: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    cached_on: Option<Vec<Ref>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    uploaded_by: Option<Ref>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    operation_id: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminImageList {
    items: Vec<AdminImage>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn list_admin_images_request_matches_contract() {
    let request = ListAdminImagesRequest {
        method: Method::GET,
        path: "/api/v1/admin/images",
        query: ListAdminImagesQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/images");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc"})
    );
    assert_eq!(
        serde_json::from_value::<ListAdminImagesQuery>(encoded).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::from_value::<ListAdminImagesQuery>(json!({})).unwrap(),
        ListAdminImagesQuery::default()
    );
}

#[test]
fn list_admin_images_query_validation_matches_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListAdminImagesQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "created_at asc", "created_at desc"] {
        assert!(serde_json::from_value::<ListAdminImagesQuery>(json!({"order_by": order})).is_ok());
    }
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": null}),
        json!({"order_by": 42}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name DESC"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": "name asc extra"}),
    ] {
        assert!(
            serde_json::from_value::<ListAdminImagesQuery>(invalid.clone()).is_err(),
            "invalid {invalid}"
        );
    }
}

#[test]
fn list_admin_images_success_response_matches_contract() {
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let encoded = json!({"items": [{
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
        "release_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
        "name": "synthetic-image", "family": "Synthetic", "version": "1.0",
        "description": "A test image", "default_user": "test",
        "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "location": "node", "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "test-node"},
        "size_bytes": 1024, "state": "ready", "enabled": true, "progress_pct": 100.0,
        "spark_ready": false, "cached_on": [],
        "uploaded_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10", "name": "test-user"},
        "uploaded_at": "2026-12-19T08:22:00Z", "etag": "\"v1\"",
        "linked_orbs": 2, "usage_by_node": [{"node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "test-node"}, "orbs": 2}],
        "operation_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", "original_available": true
    }], "total_size": 3, "next_page_token": "next-page"});
    let fixture: AdminImageList = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(fixture).unwrap(), encoded);
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminImageList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "name",
        "location",
        "size_bytes",
        "state",
        "enabled",
        "uploaded_at",
        "linked_orbs",
        "usage_by_node",
        "original_available",
    ] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminImageList>(value).is_err(),
            "missing image.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("location", json!("other")),
        ("size_bytes", json!(1.5)),
        ("state", json!("other")),
        ("enabled", json!(null)),
        ("uploaded_at", json!(42)),
        ("linked_orbs", json!(-1)),
        (
            "usage_by_node",
            json!([{"node": {"id": "x", "name": "n"}, "orbs": -1}]),
        ),
        ("usage_by_node", json!([{"node": {"id": "x"}, "orbs": 1}])),
        ("usage_by_node", json!([{"node": {"id": "x", "name": "n"}}])),
        ("original_available", json!("true")),
        ("family", json!(null)),
        ("sha256", json!("ABC")),
        ("cached_on", json!([42])),
        ("progress_pct", json!("100")),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<AdminImageList>(value).is_err(),
            "invalid image.{field}"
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
            serde_json::from_value::<AdminImageList>(value).is_err(),
            "invalid {field}"
        );
    }
    assert!(
        serde_json::from_value::<AdminImageList>(json!({"items": [], "total_size": 0})).is_ok()
    );
    assert!(
        serde_json::from_value::<AdminImageList>(
            json!({"items": [], "total_size": 0, "next_page_token": null})
        )
        .is_ok()
    );
}

#[test]
fn list_admin_images_problem_responses_match_contract() {
    for (status, code, problem_type, title, expected_code) in [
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
            StatusCode::UNAUTHORIZED,
            ErrorCode::SessionExpired,
            "session-expired",
            "Session Expired",
            "SESSION_EXPIRED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::CsrfMismatch,
            "csrf-mismatch",
            "CSRF Mismatch",
            "CSRF_MISMATCH",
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
        let uri = format!("https://nephos.dev/problems/{problem_type}");
        let mut fixture = Problem::new(&uri, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": expected_code});
        if status == StatusCode::TOO_MANY_REQUESTS {
            expected["retry_after_s"] = json!(30);
        }
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        for field in ["type", "title", "status", "code"] {
            let mut value = encoded.clone();
            value.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "missing {field}"
            );
        }
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("400")),
            ("code", json!("INVALID")),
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
