//! Verify listAdminIpPools request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const POOL_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

// This admin-only read has no path parameters, declared headers, body, or filter.
struct ListAdminIpPoolsRequest {
    method: Method,
    path: &'static str,
    query: ListAdminIpPoolsQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListAdminIpPoolsQuery {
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
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

// Mirrors the shared OrderBy pattern ^[a-z_]+( (asc|desc))?$.
fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value.as_str(), None),
    };
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID string"));
    }
    Ok(value)
}

fn interface<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if !value.chars().any(|c| !c.is_whitespace()) {
        return Err(D::Error::custom("invalid interface"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolBinding {
    #[serde(deserialize_with = "uuid")]
    node_id: String,
    #[serde(deserialize_with = "interface")]
    interface: String,
}

fn bindings<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<PoolBinding>, D::Error> {
    let value = Vec::<PoolBinding>::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("bindings must contain at least one item"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminIpPool {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    subnet_cidr: String,
    range_start: std::net::Ipv4Addr,
    range_end: std::net::Ipv4Addr,
    is_default: bool,
    nodes: Vec<Ref>,
    #[serde(deserialize_with = "bindings")]
    bindings: Vec<PoolBinding>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    in_use: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// AdminIpPoolList combines Page with the required items array.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminIpPoolList {
    items: Vec<AdminIpPool>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn pool_fixture() -> serde_json::Value {
    json!({
        "id": POOL_ID, "name": "synthetic-pool", "subnet_cidr": "192.0.2.0/24",
        "range_start": "192.0.2.10", "range_end": "192.0.2.20", "is_default": true,
        "nodes": [{"id": NODE_ID, "name": "synthetic-node"}],
        "bindings": [{"node_id": NODE_ID, "interface": "eth0"}],
        "in_use": 2, "size": 11, "created_at": "2026-12-19T08:22:00Z",
        "etag": "\"synthetic-pool-v1\""
    })
}

#[test]
fn list_admin_ip_pools_request_matches_contract() {
    let request = ListAdminIpPoolsRequest {
        method: Method::GET,
        path: "/api/v1/admin/ip-pools",
        query: ListAdminIpPoolsQuery {
            page_size: Some(50),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("created_at desc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/ip-pools");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "synthetic-next-page", "order_by": "created_at desc"})
    );
    assert_eq!(
        serde_json::from_value::<ListAdminIpPoolsQuery>(encoded.clone()).unwrap(),
        request.query
    );
    for field in ["page_size", "page_token", "order_by"] {
        let mut query = encoded.clone();
        query.as_object_mut().unwrap().remove(field);
        let decoded = serde_json::from_value::<ListAdminIpPoolsQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
    assert_eq!(
        serde_json::from_value::<ListAdminIpPoolsQuery>(json!({})).unwrap(),
        ListAdminIpPoolsQuery::default()
    );
}

#[test]
fn list_admin_ip_pools_query_validation_matches_contract() {
    for query in [
        json!({"page_size": 1}),
        json!({"page_size": 500}),
        json!({"page_token": ""}),
        json!({"order_by": "name"}),
        json!({"order_by": "name asc"}),
        json!({"order_by": "created_at desc"}),
    ] {
        let decoded = serde_json::from_value::<ListAdminIpPoolsQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
    for query in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": 42}),
        json!({"order_by": null}),
        json!({"order_by": ""}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name DESC"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": "name asc extra"}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ListAdminIpPoolsQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn list_admin_ip_pools_success_response_matches_contract() {
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let response = json!({"items": [pool_fixture()], "total_size": 2, "next_page_token": "synthetic-next-page"});
    let decoded = serde_json::from_value::<AdminIpPoolList>(response.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), response);
    for last_page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let decoded = serde_json::from_value::<AdminIpPoolList>(last_page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
    for invalid in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(
            serde_json::from_value::<AdminIpPoolList>(invalid.clone()).is_err(),
            "invalid page {invalid}"
        );
    }
}

#[test]
fn list_admin_ip_pools_item_matches_contract() {
    let fixture = pool_fixture();
    let decoded = serde_json::from_value::<AdminIpPool>(fixture.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), fixture);
    for field in ["in_use", "size", "created_at", "etag"] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(item).is_ok(),
            "optional {field}"
        );
    }
    for field in [
        "id",
        "name",
        "subnet_cidr",
        "range_start",
        "range_end",
        "is_default",
        "nodes",
        "bindings",
    ] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(item.clone()).is_err(),
            "missing {field}"
        );
        item[field] = json!(null);
        assert!(
            serde_json::from_value::<AdminIpPool>(item).is_err(),
            "null {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("name", json!(42)),
        ("subnet_cidr", json!(42)),
        ("range_start", json!("bad")),
        ("range_end", json!(42)),
        ("is_default", json!("true")),
        ("nodes", json!([{"id": "bad", "name": "node"}])),
        ("bindings", json!([])),
        (
            "bindings",
            json!([{"node_id": NODE_ID, "interface": "   "}]),
        ),
        ("bindings", json!([{"node_id": "bad", "interface": "eth0"}])),
        ("in_use", json!(null)),
        ("size", json!("11")),
        ("created_at", json!(null)),
        ("etag", json!(42)),
    ] {
        let mut item = fixture.clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<AdminIpPool>(item).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_admin_ip_pools_problem_responses_match_contract() {
    // A missing or expired session yields 401. A signed-in caller below admin
    // yields 403. The default response describes both internal errors and timeouts.
    for (status, code, slug, title, encoded_code) in [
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
            StatusCode::UNAUTHORIZED,
            ErrorCode::SessionExpired,
            "session-expired",
            "Session Expired",
            "SESSION_EXPIRED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::CsrfMismatch,
            "csrf-mismatch",
            "CSRF Mismatch",
            "CSRF_MISMATCH",
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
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
        let mut fixture = Problem::new(&problem_type, title, status, code);
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status.as_u16(),
            "code": encoded_code
        });
        if status == StatusCode::BAD_REQUEST {
            fixture.violations = Some(vec![Violation {
                field: Some("page_size".into()),
                code: ErrorCode::InvalidArgument,
                message: "Must be between 1 and 500".into(),
                limit: None,
                requested: None,
                used: None,
            }]);
            expected["violations"] = json!([{
                "field": "page_size",
                "code": "INVALID_ARGUMENT",
                "message": "Must be between 1 and 500"
            }]);
        }
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
            expected["retry_after_s"] = json!(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        let response = fixture.into_response();
        assert_eq!(response.status(), status);
        assert_eq!(response.headers()[CONTENT_TYPE], "application/problem+json");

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
