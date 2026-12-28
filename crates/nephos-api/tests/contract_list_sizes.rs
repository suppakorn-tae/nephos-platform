//! Verify listSizes request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

// The operation declares no path parameters or request headers and no body.
struct ListSizesRequest {
    method: Method,
    path: &'static str,
    query: ListSizesQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListSizesQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<u16>,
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
    if field.is_empty()
        || !field.bytes().all(|c| c.is_ascii_lowercase() || c == b'_')
        || !matches!(parts.next(), None | Some("asc" | "desc"))
        || parts.next().is_some()
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Size {
    id: String,
    series: String,
    name: String,
    full_name: String,
    millivcpu: u32,
    ram_mib: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    workload_count: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SizeList {
    items: Vec<Size>,
    total_size: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

#[test]
fn list_sizes_request_matches_contract() {
    let request = ListSizesRequest {
        method: Method::GET,
        path: "/api/v1/sizes",
        query: ListSizesQuery {
            page_size: Some(50),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/sizes");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "next-page", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListSizesQuery>(encoded).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::from_value::<ListSizesQuery>(json!({})).unwrap(),
        ListSizesQuery {
            page_size: None,
            page_token: None,
            order_by: None
        }
    );
}

#[test]
fn list_sizes_query_validation_matches_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListSizesQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "created_at desc", "name asc"] {
        assert!(serde_json::from_value::<ListSizesQuery>(json!({"order_by": order})).is_ok());
    }
    for value in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": 42}),
        json!({"order_by": null}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ListSizesQuery>(value.clone()).is_err(),
            "invalid query {value}"
        );
    }
}

#[test]
fn list_sizes_success_response_matches_contract() {
    let response = json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "series": "n1", "name": "medium", "full_name": "n1.medium", "millivcpu": 2000, "ram_mib": 4096, "workload_count": 2, "etag": "\"size-v1\""}], "total_size": 2, "next_page_token": "next-page"});
    let decoded: SizeList = serde_json::from_value(response.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(decoded).unwrap(), response);
    assert!(
        serde_json::from_value::<SizeList>(
            json!({"items": [], "total_size": 0, "next_page_token": null})
        )
        .is_ok()
    );
    for field in ["items", "total_size"] {
        let mut missing = response.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<SizeList>(missing).is_err());
    }
    for field in ["id", "series", "name", "full_name", "millivcpu", "ram_mib"] {
        let mut missing = response.clone();
        missing["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SizeList>(missing).is_err(),
            "missing {field}"
        );
    }
}

#[test]
fn list_sizes_problem_responses_match_contract() {
    for (status, code, name, title, encoded_code) in [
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
        let problem_type = format!("https://nephos.dev/problems/{name}");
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
