//! Verify getReservedRange request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const RANGE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"reserved-range-v1\"";

// This admin-only conditional GET has no request body.
struct GetReservedRangeRequest {
    method: Method,
    path: GetReservedRangePath,
    headers: GetReservedRangeHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetReservedRangePath {
    #[serde(deserialize_with = "uuid_string")]
    range: String,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("range must be a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetReservedRangeHeaders {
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ReservedRange {
    id: String,
    cidr: String,
    label: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    conflicting_vpcs: Option<Vec<Ref>>,
    created_at: String,
}

#[test]
fn request_matches_contract() {
    let request = GetReservedRangeRequest {
        method: Method::GET,
        path: GetReservedRangePath {
            range: RANGE_ID.into(),
        },
        headers: GetReservedRangeHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!("/api/v1/admin/reserved-ranges/{}", request.path.range),
        format!("/api/v1/admin/reserved-ranges/{RANGE_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"range": RANGE_ID}));
    assert_eq!(
        serde_json::from_value::<GetReservedRangePath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetReservedRangeHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetReservedRangeHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    assert!(serde_json::from_value::<GetReservedRangePath>(json!({})).is_err());
    for invalid in [
        json!(""),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        assert!(serde_json::from_value::<GetReservedRangePath>(json!({"range": invalid})).is_err());
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false), json!([])] {
        assert!(
            serde_json::from_value::<GetReservedRangeHeaders>(json!({"If-None-Match": invalid}))
                .is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = ReservedRange {
        id: RANGE_ID.into(),
        cidr: "192.0.2.0/24".into(),
        label: "synthetic-reservation".into(),
        conflicting_vpcs: Some(vec![Ref {
            id: VPC_ID.into(),
            name: "synthetic-vpc".into(),
        }]),
        created_at: "2026-12-19T08:22:00Z".into(),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"id": RANGE_ID, "cidr": "192.0.2.0/24", "label": "synthetic-reservation", "conflicting_vpcs": [{"id": VPC_ID, "name": "synthetic-vpc"}], "created_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<ReservedRange>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in ["id", "cidr", "label", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ReservedRange>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("conflicting_vpcs");
    assert!(serde_json::from_value::<ReservedRange>(missing).is_ok());
    let mut null = encoded.clone();
    null["conflicting_vpcs"] = json!(null);
    assert!(serde_json::from_value::<ReservedRange>(null).is_err());
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["conflicting_vpcs"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ReservedRange>(missing).is_err(),
            "missing conflicting_vpcs.{field}"
        );
    }
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetReservedRangeHeaders {
        if_none_match: Some(TAG.into()),
    };
    let response_status = StatusCode::NOT_MODIFIED;
    let response_body: Option<()> = None;
    assert_eq!(request.if_none_match.as_deref(), Some(TAG));
    assert_eq!(response_status.as_u16(), 304);
    assert!(response_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/bad-request",
        "Bad Request",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "Invalid reserved range ID".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid reserved range ID"}]}),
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
    }
}
