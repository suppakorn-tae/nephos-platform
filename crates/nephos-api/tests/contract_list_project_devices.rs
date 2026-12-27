//! Verify listProjectDevices request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const DEVICE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const NODE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

// The read-only GET requires at least the viewer role and has no request body.
struct ListProjectDevicesRequest {
    method: Method,
    path: String,
    query: ListProjectDevicesQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectPath {
    #[serde(deserialize_with = "uuid")]
    project: String,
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

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListProjectDevicesQuery {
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

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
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
    #[serde(skip_serializing_if = "Option::is_none")]
    class: Option<String>,
    state: DeviceState,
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

// DeviceList combines Page with a required items array of Device objects.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeviceList {
    items: Vec<Device>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn device_page_fixture() -> DeviceList {
    DeviceList {
        items: vec![Device {
            id: DEVICE.into(),
            node: Ref {
                id: NODE.into(),
                name: "synthetic-node".into(),
            },
            pci_address: "0000:41:00.0".into(),
            vendor_id: "10de".into(),
            description: "Synthetic GPU".into(),
            class: Some("GPU".into()),
            state: DeviceState::Assigned,
            project: Some(Ref {
                id: PROJECT.into(),
                name: "synthetic-project".into(),
            }),
            attached_to: None,
            node_up: Some(false),
            etag: Some("\"device-v1\"".into()),
        }],
        total_size: 2,
        next_page_token: Some("synthetic-next-page".into()),
    }
}

#[test]
fn request_matches_contract() {
    let path = ProjectPath {
        project: PROJECT.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT}));
    assert_eq!(
        serde_json::from_value::<ProjectPath>(encoded).unwrap(),
        path
    );

    let request = ListProjectDevicesRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{}/devices", path.project),
        query: ListProjectDevicesQuery {
            page_size: Some(1),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("pci_address asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/devices"
    );
    assert!(request.body.is_none());

    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 1, "page_token": "synthetic-next-page", "order_by": "pci_address asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListProjectDevicesQuery>(encoded).unwrap(),
        request.query
    );
}

#[test]
fn query_accepts_optional_parameters_and_boundaries() {
    for query in [
        json!({}),
        json!({"page_size": 1}),
        json!({"page_size": 50}),
        json!({"page_size": 500}),
        json!({"page_token": ""}),
        json!({"order_by": "pci_address"}),
        json!({"order_by": "pci_address asc"}),
        json!({"order_by": "created_at desc"}),
    ] {
        let decoded = serde_json::from_value::<ListProjectDevicesQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn path_rejects_missing_and_invalid_project_ids() {
    for path in [
        json!({}),
        json!({"project": null}),
        json!({"project": 42}),
        json!({"project": ""}),
        json!({"project": "synthetic-project"}),
        json!({"project": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"}),
        json!({"project": "g193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"}),
    ] {
        assert!(
            serde_json::from_value::<ProjectPath>(path.clone()).is_err(),
            "invalid path parameters {path}"
        );
    }
}

#[test]
fn query_rejects_invalid_parameters() {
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
        json!({"order_by": "PCI_address"}),
        json!({"order_by": "pci_address2"}),
        json!({"order_by": "pci_address sideways"}),
        json!({"order_by": "pci_address  asc"}),
    ] {
        assert!(
            serde_json::from_value::<ListProjectDevicesQuery>(query.clone()).is_err(),
            "invalid query parameters {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = device_page_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "items": [{
                "id": DEVICE,
                "node": {"id": NODE, "name": "synthetic-node"},
                "pci_address": "0000:41:00.0",
                "vendor_id": "10de",
                "description": "Synthetic GPU",
                "class": "GPU",
                "state": "assigned",
                "project": {"id": PROJECT, "name": "synthetic-project"},
                "node_up": false,
                "etag": "\"device-v1\""
            }],
            "total_size": 2,
            "next_page_token": "synthetic-next-page"
        })
    );
    assert_eq!(
        serde_json::from_value::<DeviceList>(encoded).unwrap(),
        fixture
    );
    let response = (
        StatusCode::OK,
        [(CONTENT_TYPE, "application/json")],
        serde_json::to_vec(&fixture).unwrap(),
    )
        .into_response();
    assert_eq!(response.status().as_u16(), 200);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");

    for page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let decoded = serde_json::from_value::<DeviceList>(page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
}

#[test]
fn device_list_rejects_invalid_shapes() {
    let encoded = serde_json::to_value(device_page_fixture()).unwrap();
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DeviceList>(value).is_err(),
            "missing {field}"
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
            serde_json::from_value::<DeviceList>(value).is_err(),
            "invalid {field}"
        );
    }
    for field in [
        "id",
        "node",
        "pci_address",
        "vendor_id",
        "description",
        "state",
    ] {
        let mut item = encoded["items"][0].clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Device>(item).is_err(),
            "missing device.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("device")),
        ("node", json!({"id": NODE})),
        ("pci_address", json!(42)),
        ("vendor_id", json!(42)),
        ("description", json!(null)),
        ("class", json!(false)),
        ("state", json!("unknown")),
        ("project", json!({"id": "project", "name": "synthetic"})),
        ("attached_to", json!("synthetic-orb")),
        ("node_up", json!(null)),
        ("etag", json!(null)),
    ] {
        let mut item = encoded["items"][0].clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<Device>(item).is_err(),
            "invalid device.{field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    // A missing or expired session yields 401. A caller below the viewer
    // role floor can receive 403, and a missing or hidden project yields 404.
    for (status, code, kind, title, expected_code) in [
        (
            400,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            401,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            401,
            ErrorCode::SessionExpired,
            "session-expired",
            "Session Expired",
            "SESSION_EXPIRED",
        ),
        (
            403,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            404,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            429,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (500, ErrorCode::Internal, "internal", "Internal", "INTERNAL"),
        (
            504,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{kind}");
        let mut fixture = Problem::new(
            &problem_type,
            title,
            StatusCode::from_u16(status).unwrap(),
            code,
        );
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status,
            "code": expected_code
        });
        match code {
            ErrorCode::InvalidArgument => {
                let message = "page_size must be between 1 and 500";
                fixture.violations = Some(vec![Violation {
                    field: None,
                    code,
                    message: message.into(),
                    limit: Some(500.into()),
                    requested: Some(501.into()),
                    used: None,
                }]);
                expected["violations"] = json!([{
                    "code": "INVALID_ARGUMENT",
                    "message": message,
                    "limit": 500,
                    "requested": 501
                }]);
            }
            ErrorCode::RateLimited => {
                fixture.retry_after_s = Some(30);
                expected["retry_after_s"] = json!(30);
            }
            _ => {}
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        let response = fixture.into_response();
        assert_eq!(response.status().as_u16(), status);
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
