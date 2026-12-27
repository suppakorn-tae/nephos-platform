//! Verify updateImage request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const IMAGE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

struct UpdateImageRequest {
    method: Method,
    path: String,
    headers: UpdateImageHeaders,
    content_type: &'static str,
    body: ImageUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateImageHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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
        let groups: Vec<_> = value.split('-').collect();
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
struct UpdateImagePath {
    image: ImageId,
}

// Outer Option distinguishes an omitted field from a present null in a merge patch.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "serde_json::Map<String, serde_json::Value>")]
struct ImageUpdate {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    family: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    version: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    default_user: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    spark_ready: Option<bool>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ImageUpdateFields {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    family: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    version: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    default_user: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    spark_ready: Option<bool>,
}

impl TryFrom<serde_json::Map<String, serde_json::Value>> for ImageUpdate {
    type Error = serde_json::Error;

    fn try_from(value: serde_json::Map<String, serde_json::Value>) -> Result<Self, Self::Error> {
        let fields: ImageUpdateFields = serde_json::from_value(value.into())?;
        Ok(Self {
            enabled: fields.enabled,
            family: fields.family,
            version: fields.version,
            description: fields.description,
            default_user: fields.default_user,
            spark_ready: fields.spark_ready,
        })
    }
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
struct Image {
    id: ImageId,
    name: String,
    location: ImageLocation,
    size_bytes: i64,
    state: ImageState,
    enabled: bool,
    uploaded_at: String,
}

struct ImageResponse {
    status: StatusCode,
    content_type: &'static str,
    etag: Option<String>,
    body: Image,
}

#[test]
fn update_image_request_matches_contract() {
    let request = UpdateImageRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/images/{IMAGE_ID}"),
        headers: UpdateImageHeaders {
            if_match: Some("\"image-v1\"".into()),
        },
        content_type: "application/merge-patch+json",
        body: ImageUpdate {
            enabled: Some(true),
            family: Some("Example OS".into()),
            version: Some("2".into()),
            description: Some(None),
            default_user: Some(Some("example".into())),
            spark_ready: Some(false),
        },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, format!("/api/v1/admin/images/{IMAGE_ID}"));
    assert_eq!(request.content_type, "application/merge-patch+json");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"image-v1\""}));
    assert_eq!(
        serde_json::from_value::<UpdateImageHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(UpdateImageHeaders { if_match: None }).unwrap(),
        json!({})
    );
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(
            serde_json::from_value::<UpdateImageHeaders>(json!({"If-Match": invalid})).is_err()
        );
    }
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"enabled": true, "family": "Example OS", "version": "2", "description": null, "default_user": "example", "spark_ready": false})
    );
    assert_eq!(
        serde_json::from_value::<ImageUpdate>(body).unwrap(),
        request.body
    );
}

#[test]
fn update_image_path_matches_contract() {
    let path = UpdateImagePath {
        image: ImageId(IMAGE_ID.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"image": IMAGE_ID}));
    assert_eq!(
        serde_json::from_value::<UpdateImagePath>(encoded).unwrap(),
        path
    );
    for value in [
        json!({}),
        json!(null),
        json!({"image": null}),
        json!({"image": 42}),
        json!({"image": "not-a-uuid"}),
        json!({"image": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"}),
    ] {
        assert!(serde_json::from_value::<UpdateImagePath>(value).is_err());
    }
}

#[test]
fn update_image_body_matches_contract() {
    let empty = ImageUpdate::default();
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<ImageUpdate>(json!({})).unwrap(),
        empty
    );
    for field in [
        "enabled",
        "family",
        "version",
        "description",
        "default_user",
        "spark_ready",
    ] {
        let invalid = if field == "enabled" || field == "spark_ready" {
            json!("yes")
        } else {
            json!(42)
        };
        let mut value = json!({});
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ImageUpdate>(value).is_err(),
            "invalid {field}"
        );
    }
    for field in ["enabled", "family", "version", "spark_ready"] {
        let mut value = json!({});
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<ImageUpdate>(value).is_err(),
            "null {field}"
        );
    }
    for value in [json!(null), json!([]), json!("patch"), json!(42)] {
        assert!(serde_json::from_value::<ImageUpdate>(value).is_err());
    }
}

#[test]
fn update_image_success_response_matches_contract() {
    let response = ImageResponse {
        status: StatusCode::OK,
        content_type: "application/json",
        etag: Some("\"image-v2\"".into()),
        body: Image {
            id: ImageId(IMAGE_ID.into()),
            name: "example-os".into(),
            location: ImageLocation::Nas,
            size_bytes: 4096,
            state: ImageState::Ready,
            enabled: true,
            uploaded_at: "2026-12-19T08:22:00Z".into(),
        },
    };
    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.content_type, "application/json");
    assert_eq!(response.etag.as_deref(), Some("\"image-v2\""));
    let encoded = serde_json::to_value(&response.body).unwrap();
    assert_eq!(
        encoded,
        json!({"id": IMAGE_ID, "name": "example-os", "location": "nas", "size_bytes": 4096, "state": "ready", "enabled": true, "uploaded_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<Image>(encoded.clone()).unwrap(),
        response.body
    );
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
        ("name", json!(false)),
        ("location", json!("other")),
        ("size_bytes", json!("4096")),
        ("state", json!("other")),
        ("enabled", json!(null)),
        ("uploaded_at", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Image>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn update_image_problem_responses_match_contract() {
    for (status, code, slug, title, wire_code) in [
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
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&problem_type, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": wire_code});
        if fixture.retry_after_s.is_some() {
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
