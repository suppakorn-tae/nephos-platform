//! Verify listNodeWorkloads request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// The node is a required UUID path parameter; the GET has no body.
struct ListNodeWorkloadsRequest {
    method: Method,
    path: String,
    query: ListNodeWorkloadsQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodePath {
    #[serde(deserialize_with = "uuid")]
    node: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListNodeWorkloadsQuery {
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
enum WorkloadKind {
    Orb,
    Spark,
    Cube,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum WorkloadState {
    Pending,
    Creating,
    Running,
    Stopped,
    Unknown,
    Failed,
    Deleting,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeWorkload {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    project: Ref,
    kind: WorkloadKind,
    state: WorkloadState,
    #[serde(deserialize_with = "millivcpu")]
    millivcpu: u32,
    #[serde(deserialize_with = "positive")]
    ram_mib: u64,
}

fn millivcpu<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("millivcpu must be positive"));
    }
    Ok(value)
}

fn positive<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    let value = u64::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("ram_mib must be positive"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeWorkloadList {
    items: Vec<NodeWorkload>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

const NODE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn request_matches_contract() {
    let path = NodePath { node: NODE.into() };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"node": NODE}));
    assert_eq!(serde_json::from_value::<NodePath>(encoded).unwrap(), path);
    let request = ListNodeWorkloadsRequest {
        method: Method::GET,
        path: format!("/api/v1/admin/nodes/{NODE}/workloads"),
        query: ListNodeWorkloadsQuery {
            page_size: Some(25),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/nodes/{}/workloads", path.node)
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 25, "page_token": "next-page", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListNodeWorkloadsQuery>(encoded).unwrap(),
        request.query
    );
    let empty = ListNodeWorkloadsQuery {
        page_size: None,
        page_token: None,
        order_by: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<ListNodeWorkloadsQuery>(json!({})).unwrap(),
        empty
    );
    for size in [1, 500] {
        assert_eq!(
            serde_json::from_value::<ListNodeWorkloadsQuery>(json!({"page_size": size}))
                .unwrap()
                .page_size,
            Some(size)
        );
    }
}

#[test]
fn invalid_path_matches_contract() {
    for value in [
        json!({}),
        json!({"node": null}),
        json!({"node": 42}),
        json!({"node": "not-a-uuid"}),
        json!({"node": "0193e0a47c1e7b2a9f613c2d8e4a1b07"}),
        json!({"node": "ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<NodePath>(value.clone()).is_err(),
            "invalid path {value}"
        );
    }
}

#[test]
fn invalid_query_matches_contract() {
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
            serde_json::from_value::<ListNodeWorkloadsQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let encoded = json!({"items": [{"id": NODE, "name": "synthetic-workload", "project": {"id": NODE, "name": "synthetic-project"}, "kind": "orb", "state": "unknown", "millivcpu": 1000, "ram_mib": 2048}], "total_size": 2, "next_page_token": "next-page"});
    let page = serde_json::from_value::<NodeWorkloadList>(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(page).unwrap(), encoded);
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeWorkloadList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "name",
        "project",
        "kind",
        "state",
        "millivcpu",
        "ram_mib",
    ] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NodeWorkloadList>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("project", json!({"id": NODE})),
        ("kind", json!("bad")),
        ("state", json!("bad")),
        ("millivcpu", json!(0)),
        ("millivcpu", json!(4294967296_u64)),
        ("ram_mib", json!(0)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<NodeWorkloadList>(value).is_err(),
            "invalid {field}"
        );
    }
    for value in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let page = serde_json::from_value::<NodeWorkloadList>(value).unwrap();
        assert!(page.items.is_empty());
        assert_eq!(page.next_page_token, None);
    }
}

#[test]
fn list_node_workloads_problem_responses_match_contract() {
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
