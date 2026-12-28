//! Verify updateSize request and response fixtures against the API contract.

use std::num::{NonZeroU32, NonZeroU64};

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const SIZE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[derive(Debug, PartialEq)]
struct SizeId(String);

impl Serialize for SizeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for SizeId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        let groups: Vec<_> = value.split('-').collect();
        if groups.len() != 5
            || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("size must be a UUID string"));
        }
        Ok(Self(value))
    }
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateSizePath {
    size: SizeId,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateSizeHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "serde_json::Value")]
struct UpdateSizePatch {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    millivcpu: Option<NonZeroU32>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ram_mib: Option<NonZeroU64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateSizePatchFields {
    #[serde(default, deserialize_with = "present_non_null")]
    millivcpu: Option<NonZeroU32>,
    #[serde(default, deserialize_with = "present_non_null")]
    ram_mib: Option<NonZeroU64>,
}

impl TryFrom<serde_json::Value> for UpdateSizePatch {
    type Error = String;

    fn try_from(value: serde_json::Value) -> Result<Self, Self::Error> {
        if !value.is_object() {
            return Err("patch must be an object".into());
        }
        let fields: UpdateSizePatchFields =
            serde_json::from_value(value).map_err(|error| error.to_string())?;
        Ok(Self {
            millivcpu: fields.millivcpu,
            ram_mib: fields.ram_mib,
        })
    }
}

struct UpdateSizeRequest {
    method: Method,
    path: String,
    headers: UpdateSizeHeaders,
    content_type: &'static str,
    body: UpdateSizePatch,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Size {
    id: SizeId,
    series: String,
    name: String,
    full_name: String,
    millivcpu: NonZeroU32,
    ram_mib: NonZeroU64,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    workload_count: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn update_size_request_matches_contract() {
    let request = UpdateSizeRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/sizes/{SIZE_ID}"),
        headers: UpdateSizeHeaders {
            if_match: Some("\"size-v1\"".into()),
        },
        content_type: "application/merge-patch+json",
        body: UpdateSizePatch {
            millivcpu: NonZeroU32::new(2000),
            ram_mib: NonZeroU64::new(4096),
        },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, format!("/api/v1/admin/sizes/{SIZE_ID}"));
    assert_eq!(request.content_type, "application/merge-patch+json");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"size-v1\""}));
    assert_eq!(
        serde_json::from_value::<UpdateSizeHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(UpdateSizeHeaders { if_match: None }).unwrap(),
        json!({})
    );
    for invalid in [json!(42), json!(null)] {
        assert!(serde_json::from_value::<UpdateSizeHeaders>(json!({"If-Match": invalid})).is_err());
    }
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(body, json!({"millivcpu": 2000, "ram_mib": 4096}));
    assert_eq!(
        serde_json::from_value::<UpdateSizePatch>(body).unwrap(),
        request.body
    );
}

#[test]
fn update_size_path_parameter_matches_contract() {
    let path = UpdateSizePath {
        size: SizeId(SIZE_ID.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"size": SIZE_ID}));
    assert_eq!(
        serde_json::from_value::<UpdateSizePath>(encoded).unwrap(),
        path
    );
    for value in [
        json!({}),
        json!(null),
        json!({"size": null}),
        json!({"size": 42}),
        json!({"size": "not-a-uuid"}),
        json!({"size": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"}),
    ] {
        assert!(serde_json::from_value::<UpdateSizePath>(value).is_err());
    }
}

#[test]
fn update_size_patch_validation_matches_contract() {
    for valid in [
        json!({}),
        json!({"millivcpu": 1}),
        json!({"millivcpu": 4294967295_u64}),
        json!({"ram_mib": 1}),
    ] {
        assert!(serde_json::from_value::<UpdateSizePatch>(valid).is_ok());
    }
    for invalid in [
        json!(null),
        json!([]),
        json!({"name": "medium"}),
        json!({"millivcpu": 0}),
        json!({"millivcpu": 4294967296_u64}),
        json!({"millivcpu": -1}),
        json!({"millivcpu": null}),
        json!({"millivcpu": 1.5}),
        json!({"ram_mib": 0}),
        json!({"ram_mib": -1}),
        json!({"ram_mib": null}),
        json!({"ram_mib": "4096"}),
        json!({"ram_mib": true}),
    ] {
        assert!(
            serde_json::from_value::<UpdateSizePatch>(invalid.clone()).is_err(),
            "invalid patch {invalid}"
        );
    }
}

#[test]
fn update_size_success_response_matches_contract() {
    let status = StatusCode::OK;
    let etag = "\"size-v2\"";
    let encoded = json!({"id": SIZE_ID, "series": "n1", "name": "medium", "full_name": "n1.medium", "millivcpu": 2000, "ram_mib": 4096, "workload_count": 3, "etag": "\"size-v2\""});
    let size: Size = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(status.as_u16(), 200);
    assert_eq!(etag, "\"size-v2\"");
    assert_eq!(serde_json::to_value(size).unwrap(), encoded);
    for field in ["id", "series", "name", "full_name", "millivcpu", "ram_mib"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Size>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut without_count = encoded.clone();
    without_count
        .as_object_mut()
        .unwrap()
        .remove("workload_count");
    assert!(serde_json::from_value::<Size>(without_count).is_ok());
    for (field, value) in [
        ("id", json!("invalid")),
        ("series", json!(42)),
        ("name", json!(null)),
        ("full_name", json!(false)),
        ("millivcpu", json!(0)),
        ("millivcpu", json!(4294967296_u64)),
        ("ram_mib", json!(0)),
        ("workload_count", json!("3")),
    ] {
        let mut invalid = encoded.clone();
        invalid[field] = value;
        assert!(
            serde_json::from_value::<Size>(invalid).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn update_size_problem_responses_match_contract() {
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
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": wire_code})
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
