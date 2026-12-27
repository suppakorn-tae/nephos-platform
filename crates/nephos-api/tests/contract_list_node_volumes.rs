//! Verify listNodeVolumes request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(part, len)| {
            part.len() == len && part.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        Ok(value)
    } else {
        Err(D::Error::custom("expected a UUID string"))
    }
}

fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    node: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "RawQuery")]
struct Query {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
}

#[derive(Deserialize)]
struct RawQuery {
    #[serde(default, deserialize_with = "present")]
    page_size: Option<i64>,
    #[serde(default, deserialize_with = "present")]
    page_token: Option<String>,
    #[serde(default, deserialize_with = "present")]
    order_by: Option<String>,
}

impl TryFrom<RawQuery> for Query {
    type Error = &'static str;

    fn try_from(raw: RawQuery) -> Result<Self, Self::Error> {
        if raw.page_size.is_some_and(|size| !(1..=500).contains(&size)) {
            return Err("page_size must be between 1 and 500");
        }
        if let Some(order) = &raw.order_by {
            let field = order
                .strip_suffix(" asc")
                .or_else(|| order.strip_suffix(" desc"))
                .unwrap_or(order);
            if field.is_empty() || !field.bytes().all(|c| c.is_ascii_lowercase() || c == b'_') {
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

struct Request {
    method: Method,
    path: String,
    query: Query,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Attachment {
    InUse,
    Detached,
}

fn size_gib<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
    let size = i64::deserialize(deserializer)?;
    if size < 1 {
        return Err(D::Error::custom("size_gib must be positive"));
    }
    Ok(size)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Volume {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    project: Ref,
    pool: Ref,
    #[serde(deserialize_with = "size_gib")]
    size_gib: i64,
    // Unlike an optional field, workload must be present even when null.
    #[serde(deserialize_with = "Deserialize::deserialize")]
    workload: Option<Ref>,
    attachment: Attachment,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VolumeList {
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
    items: Vec<Volume>,
}

#[test]
fn request_matches_contract() {
    let params = Path {
        node: NODE_ID.into(),
    };
    let request = Request {
        method: Method::GET,
        path: format!("/api/v1/admin/nodes/{NODE_ID}/volumes"),
        query: Query {
            page_size: Some(50),
            page_token: Some("next".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/nodes/{}/volumes", params.node)
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&params).unwrap();
    assert_eq!(path, json!({"node": NODE_ID}));
    assert_eq!(serde_json::from_value::<Path>(path).unwrap(), params);
    let query = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        query,
        json!({"page_size": 50, "page_token": "next", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<Query>(query).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<Query>(json!({})).unwrap()).unwrap(),
        json!({})
    );
}

#[test]
fn invalid_path_and_query_are_rejected() {
    for path in [
        json!({}),
        json!(null),
        json!({"node": null}),
        json!({"node": 42}),
        json!({"node": "not-a-uuid"}),
    ] {
        assert!(serde_json::from_value::<Path>(path).is_err());
    }
    for query in [
        json!(null),
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": null}),
        json!({"order_by": 42}),
        json!({"order_by": "Name desc"}),
        json!({"order_by": "name descending"}),
        json!({"order_by": ""}),
    ] {
        assert!(
            serde_json::from_value::<Query>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
    for size in [1, 500] {
        assert!(serde_json::from_value::<Query>(json!({"page_size": size})).is_ok());
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = json!({"total_size": 2, "next_page_token": "next", "items": [
        {"id": NODE_ID, "name": "data", "project": {"id": NODE_ID, "name": "project"}, "pool": {"id": NODE_ID, "name": "pool"}, "size_gib": 10, "workload": {"id": NODE_ID, "name": "vm"}, "attachment": "in_use"},
        {"id": NODE_ID, "name": "backup", "project": {"id": NODE_ID, "name": "project"}, "pool": {"id": NODE_ID, "name": "pool"}, "size_gib": 1, "workload": null, "attachment": "detached"}
    ]});
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let decoded: VolumeList = serde_json::from_value(fixture.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), fixture);
    assert!(serde_json::from_value::<VolumeList>(json!({"total_size": 0, "items": []})).is_ok());
    assert!(
        serde_json::from_value::<VolumeList>(
            json!({"total_size": 0, "items": [], "next_page_token": null})
        )
        .is_ok()
    );
    for field in ["total_size", "items"] {
        let mut value = fixture.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VolumeList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "name",
        "project",
        "pool",
        "size_gib",
        "workload",
        "attachment",
    ] {
        let mut value = fixture.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VolumeList>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("size_gib", json!(0)),
        ("attachment", json!("unknown")),
        ("workload", json!(42)),
        ("project", json!({"id": NODE_ID})),
    ] {
        let mut value = fixture.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<VolumeList>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    for (status, code, slug, title, code_text) in [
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
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text})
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
