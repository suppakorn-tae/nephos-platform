//! Verify deleteReservedRange request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/admin/reserved-ranges/{range} carries the range id as a required UUID
// path parameter and an optional If-Match header for optimistic concurrency.
// It has no request body and its role floor is admin (x-min-role).
struct DeleteReservedRangeRequest {
    method: Method,
    path: String,
    headers: DeleteReservedRangeHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteReservedRangeHeaders {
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

// The RangeId path parameter is a string in uuid format
// (components/parameters/RangeId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct RangeId(String);

impl Serialize for RangeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for RangeId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("range must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"range": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteReservedRangePath {
    range: RangeId,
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

// The contract's synthetic example for the RangeId parameter.
const RANGE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn delete_range_request_matches_contract() {
    let path_params = DeleteReservedRangePath {
        range: RangeId(RANGE_EXAMPLE.into()),
    };
    let request = DeleteReservedRangeRequest {
        method: Method::DELETE,
        path: format!("/api/v1/admin/reserved-ranges/{RANGE_EXAMPLE}"),
        headers: DeleteReservedRangeHeaders {
            if_match: Some("\"range-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/admin/reserved-ranges/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed range parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.range.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"range-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteReservedRangeHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(DeleteReservedRangeHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<DeleteReservedRangeHeaders>(json!({})).is_ok());
    // IfMatch has no pattern or minimum length in the schema.
    for value in ["", "not-an-etag", "*"] {
        assert!(
            serde_json::from_value::<DeleteReservedRangeHeaders>(json!({"If-Match": value}))
                .is_ok()
        );
    }
    assert!(serde_json::from_value::<DeleteReservedRangeHeaders>(json!({"If-Match": 42})).is_err());
    assert!(
        serde_json::from_value::<DeleteReservedRangeHeaders>(json!({"If-Match": null})).is_err()
    );
}

#[test]
fn delete_range_path_parameter_matches_contract() {
    let path_params = DeleteReservedRangePath {
        range: RangeId(RANGE_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"range": RANGE_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<DeleteReservedRangePath>(encoded.clone()).unwrap(),
        path_params
    );
    // range is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("range");
    assert!(serde_json::from_value::<DeleteReservedRangePath>(missing).is_err());
    // Only a UUID string is a valid range id; wrong types and malformed ids fail.
    for invalid in [
        json!(""),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["range"] = invalid.clone();
        assert!(
            serde_json::from_value::<DeleteReservedRangePath>(value).is_err(),
            "invalid range {invalid}"
        );
    }
    assert!(serde_json::from_value::<DeleteReservedRangePath>(json!(null)).is_err());
}

#[test]
fn delete_range_success_response_matches_contract() {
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
fn delete_range_problem_responses_match_contract() {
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
        if status == StatusCode::BAD_REQUEST {
            fixture.violations = Some(vec![Violation {
                field: None,
                code: ErrorCode::InvalidArgument,
                message: "Expected a UUID range id.".into(),
                limit: None,
                requested: None,
                used: None,
            }]);
        }
        if status == StatusCode::CONFLICT {
            fixture.detail = Some("A VPC still conflicts with this reserved range.".into());
        }
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": expected_code});
        if fixture.violations.is_some() {
            expected["violations"] =
                json!([{ "code": "INVALID_ARGUMENT", "message": "Expected a UUID range id." }]);
        }
        if fixture.detail.is_some() {
            expected["detail"] = json!("A VPC still conflicts with this reserved range.");
        }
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
