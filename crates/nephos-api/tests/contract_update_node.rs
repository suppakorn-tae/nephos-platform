//! Verify updateNode request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const NODE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

struct UpdateNodeRequest {
    method: Method,
    path: String,
    headers: Value,
    content_type: &'static str,
    body: Value,
}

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
    preferred_control: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    leader_rank: Option<i64>,
    cpu_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    effective_cpu_overcommit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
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

// Mirror the NodeUpdate schema, including presence of a nullable CPU override.
fn valid_patch(value: &Value) -> bool {
    let Some(object) = value.as_object() else {
        return false;
    };
    object.iter().all(|(key, value)| match key.as_str() {
        "preferred_control" => value.is_boolean(),
        "leader_rank" => value.as_i64().is_some_and(|rank| rank >= 0) || value.as_u64().is_some(),
        "cpu_overcommit" => value.is_null() || value.as_f64().is_some_and(|cpu| cpu >= 1.0),
        _ => false,
    }) && !(object.contains_key("cpu_overcommit")
        && (object.contains_key("preferred_control") || object.contains_key("leader_rank")))
}

fn valid_node_id(value: &Value) -> bool {
    let Some(value) = value.as_str() else {
        return false;
    };
    let groups: Vec<_> = value.split('-').collect();
    groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

#[test]
fn update_node_request_matches_contract() {
    let request = UpdateNodeRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/nodes/{NODE_ID}"),
        headers: json!({"If-Match": "\"node-v1\""}),
        content_type: "application/merge-patch+json",
        body: json!({"preferred_control": true, "leader_rank": 2}),
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, format!("/api/v1/admin/nodes/{NODE_ID}"));
    assert!(valid_node_id(&json!(NODE_ID)));
    assert_eq!(request.headers, json!({"If-Match": "\"node-v1\""}));
    assert_eq!(request.content_type, "application/merge-patch+json");
    assert!(valid_patch(&request.body));
    // No query parameters are declared for this operation.
    assert!(!request.path.contains('?'));
}

#[test]
fn path_and_header_variants_match_contract() {
    for invalid in [
        json!(null),
        json!(42),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"),
    ] {
        assert!(!valid_node_id(&invalid));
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
    let headers = Headers {
        if_match: Some("\"node-v1\"".into()),
    };
    assert_eq!(
        serde_json::from_value::<Headers>(json!({"If-Match": "\"node-v1\""})).unwrap(),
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
        json!({"cpu_overcommit": null}),
        json!({"cpu_overcommit": 1}),
        json!({"cpu_overcommit": 1.5}),
        json!({"leader_rank": 0}),
        json!({"preferred_control": false, "leader_rank": 1}),
    ] {
        assert!(valid_patch(&valid), "valid: {valid}");
    }
    for invalid in [
        json!(null),
        json!([]),
        json!({"unknown": 1}),
        json!({"preferred_control": null}),
        json!({"preferred_control": 1}),
        json!({"leader_rank": -1}),
        json!({"leader_rank": 1.5}),
        json!({"leader_rank": null}),
        json!({"cpu_overcommit": 0.99}),
        json!({"cpu_overcommit": "2"}),
        json!({"cpu_overcommit": null, "preferred_control": false}),
        json!({"cpu_overcommit": 2, "leader_rank": 0}),
    ] {
        assert!(!valid_patch(&invalid), "invalid: {invalid}");
    }
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"id": NODE_ID, "name": "node-example", "role": "voter", "is_leader": false, "health": "ready", "cpu_threads": 16, "ram_mib": 32768, "joined_at": "2026-01-01T00:00:00Z", "preferred_control": true, "leader_rank": 2, "cpu_overcommit": null, "effective_cpu_overcommit": 1.5, "etag": "\"node-v2\""});
    let node: Node = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(node).unwrap(), body);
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
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Node>(missing).is_err(),
            "missing {field}"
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
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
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
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": expected_code})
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
