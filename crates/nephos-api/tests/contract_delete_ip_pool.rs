//! Verify deleteIpPool request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/admin/ip-pools/{ip_pool} carries the IP pool id as a required UUID
// path parameter and an optional If-Match header for optimistic concurrency.
// It has no request body and its role floor is admin (x-min-role).
struct DeleteIpPoolRequest {
    method: Method,
    path: String,
    headers: DeleteIpPoolHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteIpPoolHeaders {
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

// The IpPoolId path parameter is a string in uuid format
// (components/parameters/IpPoolId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct IpPoolId(String);

impl Serialize for IpPoolId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for IpPoolId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("ip_pool must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"ip_pool": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteIpPoolPath {
    ip_pool: IpPoolId,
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

// The contract's synthetic example for the IpPoolId parameter.
const IP_POOL_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn delete_ip_pool_request_matches_contract() {
    let path_params = DeleteIpPoolPath {
        ip_pool: IpPoolId(IP_POOL_EXAMPLE.into()),
    };
    let request = DeleteIpPoolRequest {
        method: Method::DELETE,
        path: format!("/api/v1/admin/ip-pools/{IP_POOL_EXAMPLE}"),
        headers: DeleteIpPoolHeaders {
            if_match: Some("\"ip-pool-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/admin/ip-pools/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed IP pool parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.ip_pool.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"ip-pool-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteIpPoolHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(DeleteIpPoolHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<DeleteIpPoolHeaders>(json!({})).unwrap(),
        DeleteIpPoolHeaders { if_match: None }
    );
    // IfMatch has no pattern constraint; stale supplied tags yield 412.
    assert!(serde_json::from_value::<DeleteIpPoolHeaders>(json!({"If-Match": ""})).is_ok());
    assert!(serde_json::from_value::<DeleteIpPoolHeaders>(json!({"If-Match": 42})).is_err());
    assert!(serde_json::from_value::<DeleteIpPoolHeaders>(json!({"If-Match": null})).is_err());
}

#[test]
fn delete_ip_pool_path_parameter_matches_contract() {
    let path_params = DeleteIpPoolPath {
        ip_pool: IpPoolId(IP_POOL_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"ip_pool": IP_POOL_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<DeleteIpPoolPath>(encoded.clone()).unwrap(),
        path_params
    );
    // ip_pool is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("ip_pool");
    assert!(serde_json::from_value::<DeleteIpPoolPath>(missing).is_err());
    // Only a UUID string is a valid IP pool id; wrong types and malformed ids fail.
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
        value["ip_pool"] = invalid.clone();
        assert!(
            serde_json::from_value::<DeleteIpPoolPath>(value).is_err(),
            "invalid ip_pool {invalid}"
        );
    }
    assert!(serde_json::from_value::<DeleteIpPoolPath>(json!(null)).is_err());
}

#[test]
fn delete_ip_pool_success_response_matches_contract() {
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
fn delete_ip_pool_problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "The IP pool id must be a UUID.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    // Allocated addresses prevent deletion; a stale If-Match has its own 412.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::ResourceInUse,
    );
    conflict.detail = Some("The IP pool has allocated addresses and cannot be deleted.".into());
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let mut unavailable = Problem::new(
        "https://nephos.dev/problems/unavailable",
        "Unavailable",
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::Unavailable,
    );
    unavailable.retry_after_s = Some(30);

    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/invalid-argument", "title":"Invalid Argument", "status":400, "code":"INVALID_ARGUMENT", "violations":[{"code":"INVALID_ARGUMENT", "message":"The IP pool id must be a UUID."}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated", "title":"Unauthenticated", "status":401, "code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied", "title":"Permission Denied", "status":403, "code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found", "title":"Not Found", "status":404, "code":"NOT_FOUND"}),
        ),
        (
            conflict,
            json!({"type":"https://nephos.dev/problems/conflict", "title":"Conflict", "status":409, "code":"RESOURCE_IN_USE", "detail":"The IP pool has allocated addresses and cannot be deleted."}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/precondition-failed",
                "Precondition Failed",
                StatusCode::PRECONDITION_FAILED,
                ErrorCode::PreconditionFailed,
            ),
            json!({"type":"https://nephos.dev/problems/precondition-failed", "title":"Precondition Failed", "status":412, "code":"PRECONDITION_FAILED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/failed-precondition",
                "Unprocessable",
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::FailedPrecondition,
            ),
            json!({"type":"https://nephos.dev/problems/failed-precondition", "title":"Unprocessable", "status":422, "code":"FAILED_PRECONDITION"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":30}),
        ),
        (
            unavailable,
            json!({"type":"https://nephos.dev/problems/unavailable", "title":"Unavailable", "status":503, "code":"UNAVAILABLE", "retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal", "title":"Internal", "status":500, "code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded", "title":"Deadline Exceeded", "status":504, "code":"DEADLINE_EXCEEDED"}),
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
            ("status", json!("404")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    assert!(serde_json::from_value::<Problem>(json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":"30"})).is_err());
}
