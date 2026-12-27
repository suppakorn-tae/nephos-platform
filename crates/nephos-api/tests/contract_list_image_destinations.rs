//! Verify listImageDestinations request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

struct ListRequest {
    method: Method,
    path: &'static str,
    query: ListQuery,
    body: Option<()>,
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
#[serde(rename_all = "lowercase")]
enum Location {
    Nas,
    Node,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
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

fn nonnegative<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if value < 0 {
        return Err(D::Error::custom("free_bytes must be nonnegative"));
    }
    Ok(Some(value))
}

// A custom deserializer makes the nullable node required even when it is null.
fn nullable_node<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Ref>, D::Error> {
    Option::<Ref>::deserialize(deserializer)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ImageDestination {
    location: Location,
    #[serde(deserialize_with = "nullable_node")]
    node: Option<Ref>,
    #[serde(
        default,
        deserialize_with = "nonnegative",
        skip_serializing_if = "Option::is_none"
    )]
    free_bytes: Option<i64>,
    available: bool,
    recommended: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ImageDestinationList {
    items: Vec<ImageDestination>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = ListRequest {
        method: Method::GET,
        path: "/api/v1/admin/image-destinations",
        query: ListQuery {
            page_size: Some(50),
            page_token: Some("next".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/image-destinations");
    assert!(request.body.is_none());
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
fn query_constraints_match_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "name asc", "created_at desc"] {
        assert!(serde_json::from_value::<ListQuery>(json!({"order_by": order})).is_ok());
    }
    for value in [
        json!(null),
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 1}),
        json!({"page_token": null}),
        json!({"order_by": null}),
        json!({"order_by": 1}),
        json!({"order_by": ""}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name ascending"}),
        json!({"order_by": "name  asc"}),
    ] {
        assert!(
            serde_json::from_value::<ListQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
}

#[test]
fn page_and_items_match_contract() {
    let response = json!({"items": [
        {"location": "nas", "node": null, "free_bytes": 0, "available": true, "recommended": true},
        {"location": "node", "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "node-a"}, "available": false, "recommended": false, "reason": "offline"}
    ], "total_size": 3, "next_page_token": "next"});
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let decoded = serde_json::from_value::<ImageDestinationList>(response.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), response);
    for value in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
        json!({"items": [{"location": "nas", "node": null, "available": true, "recommended": false, "reason": null}], "total_size": 1}),
    ] {
        assert!(serde_json::from_value::<ImageDestinationList>(value).is_ok());
    }
    for value in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 1}),
    ] {
        assert!(
            serde_json::from_value::<ImageDestinationList>(value.clone()).is_err(),
            "invalid page {value}"
        );
    }
    let item = json!({"location": "node", "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "node-a"}, "free_bytes": 1, "available": true, "recommended": false, "reason": "ready"});
    for field in ["location", "node", "available", "recommended"] {
        let mut value = item.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ImageDestination>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("location", json!("other")),
        ("location", json!(null)),
        ("node", json!(42)),
        ("node", json!({"id": "bad", "name": "node-a"})),
        (
            "node",
            json!({"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"}),
        ),
        ("free_bytes", json!(-1)),
        ("free_bytes", json!(null)),
        ("free_bytes", json!(1.5)),
        ("available", json!(1)),
        ("recommended", json!(null)),
        ("reason", json!(false)),
    ] {
        let mut value = item.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ImageDestination>(value).is_err(),
            "invalid {field}"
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
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": encoded_code});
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
