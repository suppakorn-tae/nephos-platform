//! Verify createJoinToken request and response fixtures against the API contract.
//! The 409 replay marker is server state, not a client request field.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

struct CreateJoinTokenRequest {
    method: Method,
    path: &'static str,
    headers: RequestHeaders,
    body: JoinTokenCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RequestHeaders {
    #[serde(rename = "Idempotency-Key", skip_serializing_if = "Option::is_none")]
    idempotency_key: Option<String>,
}

// This fixture applies the requested stricter input policy: the current schema
// does not itself require node_name or forbid unknown properties.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields, try_from = "JoinTokenCreateFields")]
struct JoinTokenCreate {
    node_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_device: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    additional_disk_devices: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ttl_s: Option<u64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinTokenCreateFields {
    node_name: String,
    disk_device: Option<String>,
    additional_disk_devices: Option<Vec<String>>,
    ttl_s: Option<u64>,
}

impl TryFrom<JoinTokenCreateFields> for JoinTokenCreate {
    type Error = &'static str;

    fn try_from(fields: JoinTokenCreateFields) -> Result<Self, Self::Error> {
        let mut name = fields.node_name.bytes();
        if fields.node_name.len() > 63
            || !name.next().is_some_and(|b| b.is_ascii_lowercase())
            || !name.all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            return Err("invalid node_name");
        }
        if fields.disk_device.as_ref().is_some_and(String::is_empty) {
            return Err("empty disk_device");
        }
        if let Some(devices) = &fields.additional_disk_devices
            && (fields.disk_device.is_none()
                || devices.iter().any(String::is_empty)
                || devices
                    .iter()
                    .enumerate()
                    .any(|(i, device)| devices[..i].contains(device)))
        {
            return Err("invalid additional_disk_devices");
        }
        if fields.ttl_s.is_some_and(|ttl| ttl < 60) {
            return Err("invalid ttl_s");
        }
        Ok(Self {
            node_name: fields.node_name,
            disk_device: fields.disk_device,
            additional_disk_devices: fields.additional_disk_devices,
            ttl_s: fields.ttl_s,
        })
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct JoinToken {
    id: String,
    cluster_name: String,
    vip_address: String,
    token: String,
    command: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    ca_sha256: Option<String>,
    expires_at: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResponseHeaders {
    #[serde(rename = "Location")]
    location: String,
    #[serde(rename = "ETag")]
    etag: String,
}

#[test]
fn token_only_request_matches_contract() {
    let request = CreateJoinTokenRequest {
        method: Method::POST,
        path: "/api/v1/admin/join-tokens",
        headers: RequestHeaders {
            idempotency_key: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        },
        body: JoinTokenCreate {
            node_name: "node-1".into(),
            disk_device: None,
            additional_disk_devices: None,
            ttl_s: None,
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/join-tokens");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"})
    );
    assert_eq!(
        serde_json::from_value::<RequestHeaders>(headers).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(body, json!({"node_name": "node-1"}));
    assert_eq!(
        serde_json::from_value::<JoinTokenCreate>(body).unwrap(),
        request.body
    );
    // Omitting ttl_s leaves the schema's 3600-second default to the server.
    assert_eq!(
        serde_json::to_value(RequestHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn unattended_request_matches_contract() {
    let body = JoinTokenCreate {
        node_name: "node-2".into(),
        disk_device: Some("/dev/nvme0n1p3".into()),
        additional_disk_devices: Some(vec!["/dev/nvme1n1".into(), "/dev/nvme2n1".into()]),
        ttl_s: Some(60),
    };
    let encoded = serde_json::to_value(&body).unwrap();
    assert_eq!(
        encoded,
        json!({"node_name": "node-2", "disk_device": "/dev/nvme0n1p3", "additional_disk_devices": ["/dev/nvme1n1", "/dev/nvme2n1"], "ttl_s": 60})
    );
    assert_eq!(
        serde_json::from_value::<JoinTokenCreate>(encoded).unwrap(),
        body
    );
}

#[test]
fn invalid_request_variants_are_rejected_by_fixture_policy() {
    for invalid in [
        json!({}),
        json!({"node_name": "Node"}),
        json!({"node_name": "1node"}),
        json!({"node_name": "node", "disk_device": ""}),
        json!({"node_name": "node", "disk_device": "/dev/a", "additional_disk_devices": ["/dev/b", "/dev/b"]}),
        json!({"node_name": "node", "additional_disk_devices": ["/dev/b"]}),
        json!({"node_name": "node", "disk_device": "/dev/a", "additional_disk_devices": [""]}),
        json!({"node_name": "node", "ttl_s": 59}),
        json!({"node_name": "node", "unknown": true}),
    ] {
        assert!(
            serde_json::from_value::<JoinTokenCreate>(invalid.clone()).is_err(),
            "{invalid}"
        );
    }
}

#[test]
fn created_response_matches_contract() {
    let status = StatusCode::CREATED;
    let headers = ResponseHeaders {
        location: "/api/v1/admin/join-tokens/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        etag: "\"v1\"".into(),
    };
    let body = JoinToken {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        cluster_name: "homelab".into(),
        vip_address: "192.168.1.100".into(),
        token: "njt_example".into(),
        command: "sudo stratad join --token njt_example".into(),
        ca_sha256: Some("synthetic-ca-pin".into()),
        expires_at: "2026-12-19T08:22:00Z".into(),
    };
    assert_eq!(status.as_u16(), 201);
    let encoded_headers = serde_json::to_value(&headers).unwrap();
    assert_eq!(
        encoded_headers,
        json!({"Location": "/api/v1/admin/join-tokens/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "ETag": "\"v1\""})
    );
    assert_eq!(
        serde_json::from_value::<ResponseHeaders>(encoded_headers).unwrap(),
        headers
    );
    let encoded = serde_json::to_value(&body).unwrap();
    assert_eq!(
        encoded,
        json!({"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "cluster_name": "homelab", "vip_address": "192.168.1.100", "token": "njt_example", "command": "sudo stratad join --token njt_example", "ca_sha256": "synthetic-ca-pin", "expires_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<JoinToken>(encoded.clone()).unwrap(),
        body
    );
    for field in [
        "id",
        "cluster_name",
        "vip_address",
        "token",
        "command",
        "expires_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<JoinToken>(missing).is_err(),
            "missing {field}"
        );
    }
    let mut without_ca = encoded;
    without_ca.as_object_mut().unwrap().remove("ca_sha256");
    assert!(
        serde_json::from_value::<JoinToken>(without_ca)
            .unwrap()
            .ca_sha256
            .is_none()
    );
}

#[test]
fn problem_responses_match_contract() {
    // The operation explicitly declares 409 for the secret-only replay marker.
    let contract = include_str!("../../../api/nephos-api.yaml");
    let operation = contract
        .split("  /admin/join-tokens:\n")
        .nth(1)
        .unwrap()
        .split("  /admin/storage-pools:\n")
        .next()
        .unwrap();
    assert!(operation.contains("'409':\n          $ref: '#/components/responses/Conflict'"));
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
            StatusCode::CONFLICT,
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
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
    }
}
