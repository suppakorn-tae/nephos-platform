//! Verify listImages request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /images has no path parameters, declared request headers, or body.
struct ListImagesRequest {
    method: Method,
    path: &'static str,
    query: ListImagesQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListImagesQuery {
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
    #[serde(
        default,
        deserialize_with = "query_text",
        skip_serializing_if = "Option::is_none"
    )]
    q: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    spark_ready: Option<bool>,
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

fn query_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 128 {
        return Err(D::Error::custom("q must be at most 128 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, PartialEq)]
struct ImageId(String);

impl Serialize for ImageId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ImageId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        let groups: Vec<&str> = value.split('-').collect();
        if groups.len() != 5
            || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("image must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ImageLocation {
    Nas,
    Node,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ImageState {
    Uploading,
    Copying,
    Ready,
    Failed,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: ImageId,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Image {
    id: ImageId,
    #[serde(skip_serializing_if = "Option::is_none")]
    release_id: Option<ImageId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sha256: Option<String>,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    family: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    default_user: Option<String>,
    location: ImageLocation,
    #[serde(skip_serializing_if = "Option::is_none")]
    node: Option<Ref>,
    size_bytes: i64,
    state: ImageState,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    spark_ready: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cached_on: Option<Vec<Ref>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    uploaded_by: Option<Ref>,
    enabled: bool,
    uploaded_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ImageList {
    items: Vec<Image>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

#[test]
fn list_images_request_matches_contract() {
    let request = ListImagesRequest {
        method: Method::GET,
        path: "/api/v1/images",
        query: ListImagesQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
            q: Some("synthetic".into()),
            spark_ready: Some(true),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/images");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "name asc", "q": "synthetic", "spark_ready": true})
    );
    assert_eq!(
        serde_json::from_value::<ListImagesQuery>(encoded).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::to_value(ListImagesQuery::default()).unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<ListImagesQuery>(json!({})).unwrap(),
        ListImagesQuery::default()
    );
}

#[test]
fn list_images_query_validation_matches_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListImagesQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "created_at asc", "created_at desc"] {
        assert!(serde_json::from_value::<ListImagesQuery>(json!({"order_by": order})).is_ok());
    }
    assert!(
        serde_json::from_value::<ListImagesQuery>(
            json!({"q": "é".repeat(128), "spark_ready": false})
        )
        .is_ok()
    );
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
        json!({"order_by": ""}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name DESC"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": "name asc extra"}),
        json!({"q": "é".repeat(129)}),
        json!({"q": 42}),
        json!({"q": null}),
        json!({"spark_ready": "true"}),
        json!({"spark_ready": null}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ListImagesQuery>(invalid.clone()).is_err(),
            "invalid {invalid}"
        );
    }
}

#[test]
fn list_images_success_response_matches_contract() {
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let encoded = json!({"items": [{
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "synthetic-image",
        "location": "nas", "size_bytes": 4096, "state": "ready", "enabled": true,
        "uploaded_at": "2026-12-19T08:22:00Z", "spark_ready": true
    }], "next_page_token": "next-page", "total_size": 2});
    let fixture: ImageList = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(fixture).unwrap(), encoded);
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ImageList>(value).is_err(),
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
    ] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ImageList>(value).is_err(),
            "missing image.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("name", json!(42)),
        ("location", json!("elsewhere")),
        ("size_bytes", json!("4096")),
        ("state", json!("unknown")),
        ("enabled", json!("true")),
        ("uploaded_at", json!(null)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ImageList>(value).is_err(),
            "invalid image.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("2")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ImageList>(value).is_err(),
            "invalid {field}"
        );
    }
    for last_page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        assert!(serde_json::from_value::<ImageList>(last_page).is_ok());
    }
}

#[test]
fn list_images_problem_responses_match_contract() {
    let cases = [
        (
            "invalid-argument",
            "Invalid Argument",
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "INVALID_ARGUMENT",
        ),
        (
            "unauthenticated",
            "Unauthenticated",
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "UNAUTHENTICATED",
        ),
        (
            "session-expired",
            "Session Expired",
            StatusCode::UNAUTHORIZED,
            ErrorCode::SessionExpired,
            "SESSION_EXPIRED",
        ),
        (
            "permission-denied",
            "Permission Denied",
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "PERMISSION_DENIED",
        ),
        (
            "csrf-mismatch",
            "CSRF Mismatch",
            StatusCode::FORBIDDEN,
            ErrorCode::CsrfMismatch,
            "CSRF_MISMATCH",
        ),
        (
            "not-found",
            "Not Found",
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "NOT_FOUND",
        ),
        (
            "rate-limited",
            "Rate Limited",
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "RATE_LIMITED",
        ),
        (
            "internal",
            "Internal",
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "INTERNAL",
        ),
        (
            "deadline-exceeded",
            "Deadline Exceeded",
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "DEADLINE_EXCEEDED",
        ),
    ];
    for (slug, title, status, code, code_text) in cases {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&problem_type, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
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
