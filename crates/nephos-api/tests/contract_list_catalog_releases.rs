//! Verify listCatalogReleases request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

struct ListCatalogReleasesRequest {
    method: Method,
    path: &'static str,
    query: ListQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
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
}

fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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
    let mut parts = value.split(' ');
    let field = parts.next().unwrap_or_default();
    let direction = parts.next();
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
        || parts.next().is_some()
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Family {
    Ubuntu,
    Debian,
    Rocky,
    Almalinux,
    Fedora,
    Alpine,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ImageState {
    Uploading,
    Copying,
    Ready,
    Failed,
}

// Required nullable fields use a wrapper so omission differs from null.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Nullable<T>(Option<T>);

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CatalogRelease {
    id: String,
    family: Family,
    version: String,
    architecture: String,
    #[serde(deserialize_with = "positive_size")]
    size_bytes: u64,
    cloud_init: bool,
    source_url: String,
    #[serde(deserialize_with = "sha256")]
    sha256: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eol_at: Option<String>,
    retired: bool,
    refreshed_at: String,
    image_id: Nullable<String>,
    enabled: bool,
    state: Nullable<ImageState>,
}

fn positive_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    let value = u64::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("size_bytes must be positive"));
    }
    Ok(value)
}

fn sha256<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.len() != 64
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        return Err(D::Error::custom("invalid sha256"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CatalogReleaseList {
    items: Vec<CatalogRelease>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn release_fixture() -> serde_json::Value {
    json!({
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "family": "ubuntu",
        "version": "24.04", "architecture": "x86_64", "size_bytes": 1024,
        "cloud_init": true, "source_url": "https://example.invalid/image.qcow2",
        "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        "eol_at": "2030-01-01T00:00:00Z", "retired": false,
        "refreshed_at": "2026-12-19T08:22:00Z", "image_id": null,
        "enabled": false, "state": null
    })
}

#[test]
fn request_matches_contract() {
    let request = ListCatalogReleasesRequest {
        method: Method::GET,
        path: "/api/v1/admin/image-catalog",
        query: ListQuery {
            page_size: Some(50),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/image-catalog");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "next-page", "order_by": "created_at desc"})
    );
    assert_eq!(
        serde_json::from_value::<ListQuery>(encoded).unwrap(),
        request.query
    );
    let empty: ListQuery = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
    for value in [1, 500] {
        assert!(serde_json::from_value::<ListQuery>(json!({"page_size": value})).is_ok());
    }
    for value in ["name", "name asc", "created_at desc"] {
        assert!(serde_json::from_value::<ListQuery>(json!({"order_by": value})).is_ok());
    }
}

#[test]
fn invalid_query_variants_are_rejected() {
    for value in [
        json!(0),
        json!(501),
        json!(-1),
        json!(1.5),
        json!("50"),
        json!(null),
    ] {
        assert!(serde_json::from_value::<ListQuery>(json!({"page_size": value})).is_err());
    }
    for value in [
        json!(""),
        json!("Name"),
        json!("name1"),
        json!("name DESC"),
        json!("name  asc"),
        json!("name asc extra"),
        json!(42),
        json!(null),
    ] {
        assert!(serde_json::from_value::<ListQuery>(json!({"order_by": value})).is_err());
    }
    for value in [json!(42), json!(null)] {
        assert!(serde_json::from_value::<ListQuery>(json!({"page_token": value})).is_err());
    }
    assert!(serde_json::from_value::<ListQuery>(json!(null)).is_err());
}

#[test]
fn page_and_item_match_contract() {
    let encoded =
        json!({"items": [release_fixture()], "total_size": 2, "next_page_token": "next-page"});
    let page: CatalogReleaseList = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(page).unwrap(), encoded);
    for token in [json!(null), json!("next")] {
        assert!(
            serde_json::from_value::<CatalogReleaseList>(
                json!({"items": [], "total_size": 0, "next_page_token": token})
            )
            .is_ok()
        );
    }
    assert!(
        serde_json::from_value::<CatalogReleaseList>(json!({"items": [], "total_size": 0})).is_ok()
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<CatalogReleaseList>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, value) in [
        ("items", json!({})),
        ("total_size", json!("2")),
        ("next_page_token", json!(42)),
    ] {
        let mut invalid = encoded.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<CatalogReleaseList>(invalid).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn item_required_fields_and_constraints_match_contract() {
    let item = release_fixture();
    for field in [
        "id",
        "family",
        "version",
        "architecture",
        "size_bytes",
        "cloud_init",
        "source_url",
        "sha256",
        "retired",
        "refreshed_at",
        "image_id",
        "enabled",
        "state",
    ] {
        let mut missing = item.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<CatalogRelease>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, value) in [
        ("family", json!("unknown")),
        ("size_bytes", json!(0)),
        ("size_bytes", json!(-1)),
        ("cloud_init", json!("true")),
        ("sha256", json!("ABC")),
        ("retired", json!(1)),
        ("enabled", json!(null)),
        ("state", json!("unknown")),
        ("image_id", json!(42)),
    ] {
        let mut invalid = item.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<CatalogRelease>(invalid).is_err(),
            "invalid {field}"
        );
    }
    let mut absent_eol = item.clone();
    absent_eol.as_object_mut().unwrap().remove("eol_at");
    assert!(serde_json::from_value::<CatalogRelease>(absent_eol).is_ok());
    let mut enabled = item;
    enabled["image_id"] = json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07");
    enabled["state"] = json!("ready");
    assert!(serde_json::from_value::<CatalogRelease>(enabled).is_ok());
}

#[test]
fn problem_responses_match_contract() {
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    for (fixture, expected) in [
        (
            Problem::new(
                "https://nephos.dev/problems/invalid-argument",
                "Invalid Argument",
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidArgument,
            ),
            json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated","title":"Unauthenticated","status":401,"code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied","title":"Permission Denied","status":403,"code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found","title":"Not Found","status":404,"code":"NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited","title":"Rate Limited","status":429,"code":"RATE_LIMITED","retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal","title":"Internal","status":500,"code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded","title":"Deadline Exceeded","status":504,"code":"DEADLINE_EXCEEDED"}),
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
            ("status", json!("400")),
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
