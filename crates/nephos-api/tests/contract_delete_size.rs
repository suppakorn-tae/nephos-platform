//! Verify deleteSize request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/admin/sizes/{size} carries the size id as a required UUID
// path parameter and an optional If-Match header for optimistic concurrency.
// It has no request body and its role floor is admin (x-min-role).
struct DeleteSizeRequest {
    method: Method,
    path: String,
    headers: DeleteSizeHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSizeHeaders {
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

// The SizeId path parameter is a string in uuid format
// (components/parameters/SizeId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct SizeId(String);

impl Serialize for SizeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for SizeId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("size must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"size": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSizePath {
    size: SizeId,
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

// The contract's synthetic example for the SizeId parameter.
const SIZE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn delete_size_request_matches_contract() {
    let path_params = DeleteSizePath {
        size: SizeId(SIZE_EXAMPLE.into()),
    };
    let request = DeleteSizeRequest {
        method: Method::DELETE,
        path: format!("/api/v1/admin/sizes/{SIZE_EXAMPLE}"),
        headers: DeleteSizeHeaders {
            if_match: Some("\"size-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/admin/sizes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed size parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.size.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"size-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteSizeHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(DeleteSizeHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<DeleteSizeHeaders>(json!({"If-Match": 42})).is_err());
    assert!(serde_json::from_value::<DeleteSizeHeaders>(json!({"If-Match": null})).is_err());
}

#[test]
fn delete_size_path_parameter_matches_contract() {
    let path_params = DeleteSizePath {
        size: SizeId(SIZE_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"size": SIZE_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<DeleteSizePath>(encoded.clone()).unwrap(),
        path_params
    );
    // size is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("size");
    assert!(serde_json::from_value::<DeleteSizePath>(missing).is_err());
    // Only a UUID string is a valid size id; wrong types and malformed ids fail.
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
        value["size"] = invalid.clone();
        assert!(
            serde_json::from_value::<DeleteSizePath>(value).is_err(),
            "invalid size {invalid}"
        );
    }
    assert!(serde_json::from_value::<DeleteSizePath>(json!(null)).is_err());
}

#[test]
fn delete_size_success_response_matches_contract() {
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
fn delete_size_problem_responses_match_contract() {
    // One representative code for each declared response, including both
    // statuses described by the default server error response.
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
            ErrorCode::ResourceInUse,
            "conflict",
            "Conflict",
            "RESOURCE_IN_USE",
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
        let uri = format!("https://nephos.dev/problems/{problem_type}");
        let mut fixture = Problem::new(&uri, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": expected_code});
        if fixture.retry_after_s.is_some() {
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
