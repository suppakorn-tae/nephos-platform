//! Verify updateDevice request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const DEVICE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

struct UpdateDeviceRequest {
    method: Method,
    path: String,
    headers: Value,
    content_type: &'static str,
    body: Value,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Headers {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_string<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

fn is_uuid(value: &Value) -> bool {
    let Some(value) = value.as_str() else {
        return false;
    };
    let groups: Vec<_> = value.split('-').collect();
    groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

// DeviceUpdate permits additional properties; preserve them in this schema mirror.
fn valid_patch(value: &Value) -> bool {
    let Some(object) = value.as_object() else {
        return false;
    };
    object.iter().all(|(key, value)| match key.as_str() {
        "assignable" => value.is_boolean(),
        "project_id" => value.is_null() || is_uuid(value),
        _ => true,
    })
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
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
        deserialize_with = "present_bool",
        skip_serializing_if = "Option::is_none"
    )]
    node_up: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn present_bool<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<bool>, D::Error> {
    bool::deserialize(deserializer).map(Some)
}

#[test]
fn request_matches_contract() {
    // updateDevice is an admin-only write; DeviceId is a required UUID path
    // parameter and IfMatch is an optional string header.
    let request = UpdateDeviceRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/devices/{DEVICE_ID}"),
        headers: json!({"If-Match": "\"device-v1\""}),
        content_type: "application/merge-patch+json",
        body: json!({"assignable": true, "project_id": PROJECT_ID}),
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, format!("/api/v1/admin/devices/{DEVICE_ID}"));
    assert!(!request.path.contains('?'));
    assert!(is_uuid(&json!(DEVICE_ID)));
    assert_eq!(request.headers, json!({"If-Match": "\"device-v1\""}));
    assert_eq!(request.content_type, "application/merge-patch+json");
    assert!(valid_patch(&request.body));
}

#[test]
fn path_and_header_variants_match_contract() {
    for invalid in [
        json!(null),
        json!(42),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"),
    ] {
        assert!(!is_uuid(&invalid));
    }
    let headers = Headers {
        if_match: Some("\"device-v1\"".into()),
    };
    assert_eq!(
        serde_json::from_value::<Headers>(json!({"If-Match": "\"device-v1\""})).unwrap(),
        headers
    );
    assert_eq!(
        serde_json::to_value(Headers { if_match: None }).unwrap(),
        json!({})
    );
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<Headers>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn merge_patch_variants_match_contract() {
    for valid in [
        json!({}),
        json!({"project_id": null}),
        json!({"assignable": false}),
        json!({"project_id": PROJECT_ID}),
    ] {
        assert!(valid_patch(&valid), "valid: {valid}");
    }
    for invalid in [
        json!(null),
        json!([]),
        json!("patch"),
        json!({"assignable": null}),
        json!({"assignable": "true"}),
        json!({"project_id": 42}),
        json!({"project_id": "not-a-uuid"}),
    ] {
        assert!(!valid_patch(&invalid), "invalid: {invalid}");
    }
    // No additionalProperties restriction is declared on DeviceUpdate. Even
    // id and Device's read-only etag are unspecified properties in this schema.
    for additional in [
        json!({"unknown": 1}),
        json!({"id": DEVICE_ID}),
        json!({"etag": "\"device-v1\""}),
    ] {
        assert!(
            valid_patch(&additional),
            "additional property: {additional}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"id": DEVICE_ID, "node": {"id": PROJECT_ID, "name": "synthetic-node"}, "pci_address": "0000:41:00.0", "vendor_id": "10de", "description": "Synthetic device", "class": "GPU", "state": "assigned", "project": {"id": PROJECT_ID, "name": "synthetic-project"}, "attached_to": null, "node_up": true, "etag": "\"device-v2\""});
    let device: Device = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        json!({"ETag": "\"device-v2\""})["ETag"],
        device.etag.as_deref().unwrap()
    );
    let mut encoded = serde_json::to_value(&device).unwrap();
    encoded["attached_to"] = Value::Null;
    assert_eq!(encoded, body);
    for field in [
        "id",
        "node",
        "pci_address",
        "vendor_id",
        "description",
        "state",
    ] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Device>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name"] {
        let mut missing = body.clone();
        missing["node"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Device>(missing).is_err(),
            "missing node {field}"
        );
    }
    for (field, invalid) in [
        ("state", json!("unknown")),
        ("node_up", json!(null)),
        ("etag", json!(null)),
        ("project", json!(42)),
    ] {
        let mut value = body.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Device>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    for (status, code, slug, title, expected_code) in [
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
            StatusCode::CONFLICT,
            ErrorCode::ResourceInUse,
            "conflict",
            "Conflict",
            "RESOURCE_IN_USE",
        ),
        (
            StatusCode::PRECONDITION_FAILED,
            ErrorCode::PreconditionFailed,
            "precondition-failed",
            "Precondition Failed",
            "PRECONDITION_FAILED",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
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
        let mut fixture = Problem::new(&problem_type, title, status, code);
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": expected_code});
        if status == StatusCode::BAD_REQUEST {
            fixture.violations = Some(vec![Violation {
                field: Some("assignable".into()),
                code: ErrorCode::InvalidArgument,
                message: "Expected a boolean.".into(),
                limit: None,
                requested: None,
                used: None,
            }]);
            expected["violations"] = json!([{"field": "assignable", "code": "INVALID_ARGUMENT", "message": "Expected a boolean."}]);
        }
        if status == StatusCode::CONFLICT {
            fixture.detail = Some("An attached device cannot be unassigned.".into());
            expected["detail"] = json!("An attached device cannot be unassigned.");
        }
        if status == StatusCode::PRECONDITION_FAILED {
            fixture.detail = Some("If-Match does not match the current ETag.".into());
            expected["detail"] = json!("If-Match does not match the current ETag.");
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
