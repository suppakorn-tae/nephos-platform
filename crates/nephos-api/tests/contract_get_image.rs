//! Verify getImage request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const IMAGE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

struct GetImageRequest {
    method: Method,
    path: String,
    headers: GetImageHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetImageHeaders {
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
struct GetImagePath {
    image: ImageId,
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

#[test]
fn get_image_request_matches_contract() {
    let request = GetImageRequest {
        method: Method::GET,
        path: format!("/api/v1/images/{IMAGE_ID}"),
        headers: GetImageHeaders {
            if_none_match: Some("\"image-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, format!("/api/v1/images/{IMAGE_ID}"));
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"image-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetImageHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetImageHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    for invalid in [json!(42), json!(null), json!(false)] {
        assert!(
            serde_json::from_value::<GetImageHeaders>(json!({"If-None-Match": invalid})).is_err()
        );
    }
}

#[test]
fn get_image_path_parameter_matches_contract() {
    let path = GetImagePath {
        image: ImageId(IMAGE_ID.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"image": IMAGE_ID}));
    assert_eq!(
        serde_json::from_value::<GetImagePath>(encoded).unwrap(),
        path
    );
    assert!(serde_json::from_value::<GetImagePath>(json!({})).is_err());
    assert!(serde_json::from_value::<GetImagePath>(json!(null)).is_err());
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        assert!(serde_json::from_value::<GetImagePath>(json!({"image": invalid})).is_err());
    }
}

#[test]
fn get_image_success_response_matches_contract() {
    let image = Image {
        id: ImageId(IMAGE_ID.into()),
        release_id: None,
        sha256: None,
        name: "example-image".into(),
        family: None,
        version: None,
        description: None,
        default_user: None,
        location: ImageLocation::Nas,
        node: None,
        size_bytes: 4096,
        state: ImageState::Ready,
        progress_pct: None,
        spark_ready: None,
        cached_on: None,
        uploaded_by: None,
        enabled: true,
        uploaded_at: "2026-12-19T08:22:00Z".into(),
        etag: None,
    };
    let encoded = serde_json::to_value(&image).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        encoded,
        json!({"id": IMAGE_ID, "name": "example-image", "location": "nas", "size_bytes": 4096, "state": "ready", "enabled": true, "uploaded_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<Image>(encoded.clone()).unwrap(),
        image
    );
    let mut full = encoded.clone();
    full["release_id"] = json!(IMAGE_ID);
    full["sha256"] = json!("a".repeat(64));
    full["family"] = json!("Example");
    full["version"] = json!("1.0");
    full["description"] = json!("Synthetic image");
    full["default_user"] = json!("example");
    full["node"] = json!({"id": IMAGE_ID, "name": "example-node"});
    full["progress_pct"] = json!(100.0);
    full["spark_ready"] = json!(true);
    full["cached_on"] = json!([{"id": IMAGE_ID, "name": "example-node"}]);
    full["uploaded_by"] = json!({"id": IMAGE_ID, "name": "example-user"});
    full["etag"] = json!("\"image-v1\"");
    let decoded = serde_json::from_value::<Image>(full.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), full);
    for field in [
        "id",
        "name",
        "location",
        "size_bytes",
        "state",
        "enabled",
        "uploaded_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Image>(missing).is_err(),
            "missing {field}"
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
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Image>(value).is_err(),
            "invalid {field}"
        );
    }
    let etag = "\"image-v1\"";
    assert_eq!(serde_json::to_value(etag).unwrap(), json!("\"image-v1\""));
}

#[test]
fn get_image_not_modified_response_matches_contract() {
    let status = StatusCode::NOT_MODIFIED;
    let body: Option<()> = None;
    assert_eq!(status.as_u16(), 304);
    assert!(body.is_none());
}

#[test]
fn get_image_problem_responses_match_contract() {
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
