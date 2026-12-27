//! Verify listNodeInterfaces request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const NODE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

struct ListNodeInterfacesRequest {
    method: Method,
    path: String,
    query: ListQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodePath {
    #[serde(deserialize_with = "node_id")]
    node: String,
}

fn node_id<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("node must be a UUID string"));
    }
    Ok(value)
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "RawQuery")]
struct ListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
}

#[derive(Deserialize)]
struct RawQuery {
    #[serde(default, deserialize_with = "present_non_null")]
    page_size: Option<i64>,
    #[serde(default, deserialize_with = "present_non_null")]
    page_token: Option<String>,
    #[serde(default, deserialize_with = "present_non_null")]
    order_by: Option<String>,
}

impl TryFrom<RawQuery> for ListQuery {
    type Error = &'static str;

    fn try_from(raw: RawQuery) -> Result<Self, Self::Error> {
        if raw.page_size.is_some_and(|size| !(1..=500).contains(&size)) {
            return Err("page_size out of range");
        }
        if let Some(order) = &raw.order_by {
            let mut parts = order.split(' ');
            let field = parts.next().unwrap_or_default();
            if field.is_empty()
                || !field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
                || !matches!(parts.next(), None | Some("asc" | "desc"))
                || parts.next().is_some()
            {
                return Err("invalid order_by");
            }
        }
        Ok(Self {
            page_size: raw.page_size,
            page_token: raw.page_token,
            order_by: raw.order_by,
        })
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct HostInterface {
    name: String,
    link_up: bool,
    #[serde(
        default,
        deserialize_with = "vlan_id",
        skip_serializing_if = "Option::is_none"
    )]
    vlan_id: Option<i64>,
}

fn vlan_id<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let id = i64::deserialize(deserializer)?;
    if !(1..=4094).contains(&id) {
        return Err(D::Error::custom("vlan_id out of range"));
    }
    Ok(Some(id))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct HostInterfaceList {
    items: Vec<HostInterface>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn request_matches_contract() {
    let path = NodePath {
        node: NODE_EXAMPLE.into(),
    };
    let request = ListNodeInterfacesRequest {
        method: Method::GET,
        path: format!("/api/v1/admin/nodes/{NODE_EXAMPLE}/interfaces"),
        query: ListQuery {
            page_size: Some(50),
            page_token: Some("next".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/nodes/{}/interfaces", path.node)
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"node": NODE_EXAMPLE}));
    assert_eq!(serde_json::from_value::<NodePath>(encoded).unwrap(), path);
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "next", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListQuery>(encoded).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<ListQuery>(json!({})).unwrap()).unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for value in [
        json!({}),
        json!(null),
        json!({"node": null}),
        json!({"node": 42}),
        json!({"node": "bad"}),
        json!({"node": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"}),
    ] {
        assert!(serde_json::from_value::<NodePath>(value).is_err());
    }
    for value in [
        json!(null),
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 1}),
        json!({"page_token": null}),
        json!({"order_by": null}),
        json!({"order_by": 1}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name ascending"}),
        json!({"order_by": "name  asc"}),
    ] {
        assert!(
            serde_json::from_value::<ListQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListQuery>(json!({"page_size": size})).is_ok());
    }
}

#[test]
fn success_response_matches_contract() {
    let response = json!({"items": [{"name": "eth0", "link_up": true, "vlan_id": 42}, {"name": "eth1", "link_up": false}], "total_size": 2, "next_page_token": "next"});
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let decoded = serde_json::from_value::<HostInterfaceList>(response.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), response);
    assert!(
        serde_json::from_value::<HostInterfaceList>(
            json!({"items": [], "total_size": 0, "next_page_token": null})
        )
        .is_ok()
    );
    for value in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 1}),
        json!({"items": [{"link_up": true}], "total_size": 1}),
        json!({"items": [{"name": "eth0"}], "total_size": 1}),
        json!({"items": [{"name": 1, "link_up": true}], "total_size": 1}),
        json!({"items": [{"name": "eth0", "link_up": 1}], "total_size": 1}),
        json!({"items": [{"name": "eth0", "link_up": true, "vlan_id": 0}], "total_size": 1}),
        json!({"items": [{"name": "eth0", "link_up": true, "vlan_id": 4095}], "total_size": 1}),
        json!({"items": [{"name": "eth0", "link_up": true, "vlan_id": null}], "total_size": 1}),
    ] {
        assert!(
            serde_json::from_value::<HostInterfaceList>(value.clone()).is_err(),
            "invalid response {value}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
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
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": encoded_code})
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
