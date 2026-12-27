//! Verify listNodesSummary request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

struct ListNodesRequest {
    method: Method,
    path: &'static str,
    query: ListNodesQuery,
    body: Option<()>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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
        || !field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
        || parts.next().is_some()
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListNodesQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeSummary {
    #[serde(deserialize_with = "uuid_string")]
    id: String,
    name: String,
    up: bool,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    free_millivcpu: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    free_ram_mib: Option<i64>,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("id must be a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeSummaryList {
    items: Vec<NodeSummary>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn list_nodes_request_matches_contract() {
    let request = ListNodesRequest {
        method: Method::GET,
        path: "/api/v1/nodes",
        query: ListNodesQuery {
            page_size: Some(50),
            page_token: Some("opaque-token".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/nodes");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "opaque-token", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListNodesQuery>(encoded).unwrap(),
        request.query
    );
    let empty: ListNodesQuery = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
}

#[test]
fn list_nodes_query_constraints_match_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListNodesQuery>(json!({"page_size": size})).is_ok());
    }
    for invalid in [
        json!(0),
        json!(501),
        json!(-1),
        json!(1.5),
        json!("50"),
        json!(null),
    ] {
        assert!(serde_json::from_value::<ListNodesQuery>(json!({"page_size": invalid})).is_err());
    }
    for order in ["name", "created_at desc", "name asc"] {
        assert!(serde_json::from_value::<ListNodesQuery>(json!({"order_by": order})).is_ok());
    }
    for invalid in [
        json!(""),
        json!("Name"),
        json!("name  asc"),
        json!("name sideways"),
        json!("name asc extra"),
        json!(42),
        json!(null),
    ] {
        assert!(serde_json::from_value::<ListNodesQuery>(json!({"order_by": invalid})).is_err());
    }
    for invalid in [json!(42), json!(null)] {
        assert!(serde_json::from_value::<ListNodesQuery>(json!({"page_token": invalid})).is_err());
    }
    assert!(serde_json::from_value::<ListNodesQuery>(json!(null)).is_err());
}

#[test]
fn list_nodes_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let encoded = json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "node-a", "up": true, "free_millivcpu": 1200, "free_ram_mib": 2048}], "total_size": 2, "next_page_token": "next-page"});
    let page: NodeSummaryList = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(page).unwrap(), encoded);
    for last in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        assert!(serde_json::from_value::<NodeSummaryList>(last).is_ok());
    }
    let minimal = json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "node-b", "up": false}], "total_size": 1});
    assert!(serde_json::from_value::<NodeSummaryList>(minimal).is_ok());
    for field in ["items", "total_size"] {
        let mut invalid = encoded.clone();
        invalid.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeSummaryList>(invalid).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "up"] {
        let mut invalid = encoded.clone();
        invalid["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeSummaryList>(invalid).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad-uuid")),
        ("name", json!(42)),
        ("up", json!("true")),
        ("free_millivcpu", json!(null)),
        ("free_ram_mib", json!(1.5)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<NodeSummaryList>(value).is_err(),
            "invalid {field}"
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
            serde_json::from_value::<NodeSummaryList>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_nodes_problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: Some("page_size".into()),
        code: ErrorCode::InvalidArgument,
        message: "Must be between 1 and 500".into(),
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
            json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "page_size", "code": "INVALID_ARGUMENT", "message": "Must be between 1 and 500"}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type": "https://nephos.dev/problems/internal", "title": "Internal", "status": 500, "code": "INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type": "https://nephos.dev/problems/deadline-exceeded", "title": "Deadline Exceeded", "status": 504, "code": "DEADLINE_EXCEEDED"}),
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
