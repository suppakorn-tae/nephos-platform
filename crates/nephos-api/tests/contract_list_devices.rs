//! Verify listDevices request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const DEVICE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

// This admin-only read has no path parameters, declared request headers or body.
struct ListDevicesRequest {
    method: Method,
    path: &'static str,
    query: ListDevicesQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListDevicesQuery {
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
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    node: Option<String>,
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

fn optional_uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    uuid(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum DeviceState {
    Found,
    Assignable,
    Assigned,
    Attached,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Device {
    #[serde(deserialize_with = "uuid")]
    id: String,
    node: Ref,
    pci_address: String,
    vendor_id: String,
    description: String,
    state: DeviceState,
    #[serde(skip_serializing_if = "Option::is_none")]
    class: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    attached_to: Option<Ref>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    node_up: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// DeviceList combines the shared Page schema with the required items array.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeviceList {
    items: Vec<Device>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn device_fixture() -> serde_json::Value {
    json!({
        "id": DEVICE_ID,
        "node": {"id": NODE_ID, "name": "synthetic-node"},
        "pci_address": "0000:41:00.0",
        "vendor_id": "ffff",
        "description": "Synthetic PCI device",
        "state": "found"
    })
}

#[test]
fn list_devices_request_matches_contract() {
    let request = ListDevicesRequest {
        method: Method::GET,
        path: "/api/v1/admin/devices",
        query: ListDevicesQuery {
            page_size: Some(50),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("created_at desc".into()),
            node: Some(NODE_ID.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/devices");
    assert!(request.body.is_none());

    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({
            "page_size": 50,
            "page_token": "synthetic-next-page",
            "order_by": "created_at desc",
            "node": NODE_ID
        })
    );
    assert_eq!(
        serde_json::from_value::<ListDevicesQuery>(encoded.clone()).unwrap(),
        request.query
    );

    for field in ["page_size", "page_token", "order_by", "node"] {
        let mut query = encoded.clone();
        query.as_object_mut().unwrap().remove(field);
        let decoded = serde_json::from_value::<ListDevicesQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
    assert_eq!(
        serde_json::from_value::<ListDevicesQuery>(json!({})).unwrap(),
        ListDevicesQuery::default()
    );
    for query in [
        json!({"page_size": 1}),
        json!({"page_size": 500}),
        json!({"page_token": ""}),
        json!({"order_by": "pci_address"}),
        json!({"order_by": "pci_address asc"}),
        json!({"node": NODE_ID.to_ascii_uppercase()}),
    ] {
        let decoded = serde_json::from_value::<ListDevicesQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn list_devices_rejects_invalid_query_parameters() {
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
        json!({"order_by": "name ascending"}),
        json!({"order_by": "name  asc"}),
        json!({"node": 42}),
        json!({"node": null}),
        json!({"node": "synthetic-node"}),
        json!({"node": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"}),
    ] {
        assert!(
            serde_json::from_value::<ListDevicesQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn list_devices_success_response_matches_contract() {
    let mut device = device_fixture();
    device["class"] = json!("GPU");
    device["project"] = json!({
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
        "name": "synthetic-project"
    });
    device["attached_to"] = json!({
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a",
        "name": "synthetic-workload"
    });
    device["state"] = json!("attached");
    device["node_up"] = json!(true);
    device["etag"] = json!("\"synthetic-device-v1\"");

    assert_eq!(StatusCode::OK.as_u16(), 200);
    let response =
        json!({"items": [device], "total_size": 2, "next_page_token": "synthetic-next-page"});
    let decoded = serde_json::from_value::<DeviceList>(response.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), response);

    for last_page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let decoded = serde_json::from_value::<DeviceList>(last_page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
}

#[test]
fn list_devices_rejects_invalid_page_shapes() {
    for response in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(
            serde_json::from_value::<DeviceList>(response.clone()).is_err(),
            "invalid page {response}"
        );
    }
}

#[test]
fn list_devices_item_matches_contract() {
    let fixture = device_fixture();
    for state in ["found", "assignable", "assigned", "attached"] {
        let mut device = fixture.clone();
        device["state"] = json!(state);
        let decoded = serde_json::from_value::<Device>(device.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), device);
    }

    let mut nullable = fixture.clone();
    for field in ["class", "project", "attached_to"] {
        nullable[field] = json!(null);
    }
    let decoded = serde_json::from_value::<Device>(nullable).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), fixture);

    for field in [
        "id",
        "node",
        "pci_address",
        "vendor_id",
        "description",
        "state",
    ] {
        let mut device = fixture.clone();
        device.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Device>(device.clone()).is_err(),
            "missing {field}"
        );
        device[field] = json!(null);
        assert!(
            serde_json::from_value::<Device>(device).is_err(),
            "null {field}"
        );
    }

    for (field, invalid) in [
        ("id", json!("not-a-uuid")),
        ("node", json!({"id": NODE_ID})),
        ("node", json!({"name": "synthetic-node"})),
        (
            "node",
            json!({"id": "not-a-uuid", "name": "synthetic-node"}),
        ),
        ("pci_address", json!(42)),
        ("vendor_id", json!(42)),
        ("description", json!(false)),
        ("state", json!("unknown")),
        ("class", json!(42)),
        ("project", json!({})),
        ("attached_to", json!("synthetic-workload")),
        ("node_up", json!(null)),
        ("etag", json!(null)),
    ] {
        let mut device = fixture.clone();
        device[field] = invalid;
        assert!(
            serde_json::from_value::<Device>(device).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_devices_problem_responses_match_contract() {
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
