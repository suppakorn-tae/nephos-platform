//! Verify listNodes request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/admin/nodes has no path parameters, headers, or body.
struct ListNodesRequest {
    method: Method,
    path: &'static str,
    query: ListNodesQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListNodesQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present",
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

fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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
    let direction = parts.next();
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
        || parts.next().is_some()
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum NodeRole {
    Voter,
    Learner,
    Compute,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum NodeHealth {
    Ready,
    Unreachable,
    Upgrading,
    Joining,
}

// Required Node fields and optional fields exercised by this fixture.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Node {
    id: String,
    name: String,
    role: NodeRole,
    is_leader: bool,
    health: NodeHealth,
    cpu_threads: i64,
    ram_mib: i64,
    joined_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeList {
    items: Vec<Node>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn list_nodes_request_matches_contract() {
    let request = ListNodesRequest {
        method: Method::GET,
        path: "/api/v1/admin/nodes",
        query: ListNodesQuery {
            page_size: Some(25),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/nodes");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 25, "page_token": "next-page", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListNodesQuery>(encoded).unwrap(),
        request.query
    );
    let empty = ListNodesQuery {
        page_size: None,
        page_token: None,
        order_by: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<ListNodesQuery>(json!({})).unwrap(),
        empty
    );
    for size in [1, 500] {
        assert_eq!(
            serde_json::from_value::<ListNodesQuery>(json!({"page_size": size}))
                .unwrap()
                .page_size,
            Some(size)
        );
    }
}

#[test]
fn list_nodes_invalid_query_matches_contract() {
    for value in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "25"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": "Name asc"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": ""}),
        json!({"order_by": 42}),
        json!({"order_by": null}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ListNodesQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
}

#[test]
fn list_nodes_success_response_matches_contract() {
    let status = StatusCode::OK;
    let page = NodeList {
        items: vec![Node {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            name: "synthetic-node".into(),
            role: NodeRole::Voter,
            is_leader: true,
            health: NodeHealth::Ready,
            cpu_threads: 8,
            ram_mib: 16384,
            joined_at: "2026-12-19T08:22:00Z".into(),
            etag: Some("\"node-v1\"".into()),
        }],
        total_size: 2,
        next_page_token: Some("next-page".into()),
    };
    assert_eq!(status.as_u16(), 200);
    let encoded = serde_json::to_value(&page).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "synthetic-node", "role": "voter", "is_leader": true, "health": "ready", "cpu_threads": 8, "ram_mib": 16384, "joined_at": "2026-12-19T08:22:00Z", "etag": "\"node-v1\""}], "total_size": 2, "next_page_token": "next-page"})
    );
    assert_eq!(
        serde_json::from_value::<NodeList>(encoded.clone()).unwrap(),
        page
    );
    for field in ["items", "total_size"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeList>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "name",
        "role",
        "is_leader",
        "health",
        "cpu_threads",
        "ram_mib",
        "joined_at",
    ] {
        let mut missing = encoded.clone();
        missing["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeList>(missing).is_err(),
            "missing node {field}"
        );
    }
    for (field, invalid) in [
        ("role", json!("unknown")),
        ("health", json!("unknown")),
        ("is_leader", json!("true")),
        ("cpu_threads", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<NodeList>(value).is_err(),
            "invalid node {field}"
        );
    }
    for value in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let last = serde_json::from_value::<NodeList>(value).unwrap();
        assert!(last.items.is_empty());
        assert_eq!(last.next_page_token, None);
    }
    for value in [
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(serde_json::from_value::<NodeList>(value).is_err());
    }
}

#[test]
fn list_nodes_problem_responses_match_contract() {
    for (status, code, kind, title, expected_code) in [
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
        let mut fixture = Problem::new(
            format!("https://nephos.dev/problems/{kind}"),
            title,
            status,
            code,
        );
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": format!("https://nephos.dev/problems/{kind}"), "title": title, "status": status.as_u16(), "code": expected_code});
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
