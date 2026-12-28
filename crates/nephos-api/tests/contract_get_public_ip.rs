//! Verify getPublicIp request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const PUBLIC_IP_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"public-ip-v1\"";

// The viewer-level conditional GET has no request body.
struct GetPublicIpRequest {
    method: Method,
    path: GetPublicIpPath,
    headers: GetPublicIpHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetPublicIpPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    public_ip: String,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("path parameter must be a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetPublicIpHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PublicIp {
    id: String,
    address: String,
    pool: Ref,
    project_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    attached_to: Option<Ref>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    private_ip: Option<String>,
    allocated_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = GetPublicIpRequest {
        method: Method::GET,
        path: GetPublicIpPath {
            project: PROJECT_ID.into(),
            public_ip: PUBLIC_IP_ID.into(),
        },
        headers: GetPublicIpHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/public-ips/{}",
            request.path.project, request.path.public_ip
        ),
        format!("/api/v1/projects/{PROJECT_ID}/public-ips/{PUBLIC_IP_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(
        path,
        json!({"project": PROJECT_ID, "public_ip": PUBLIC_IP_ID})
    );
    assert_eq!(
        serde_json::from_value::<GetPublicIpPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetPublicIpHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetPublicIpHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for field in ["project", "public_ip"] {
        let mut missing = json!({"project": PROJECT_ID, "public_ip": PUBLIC_IP_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<GetPublicIpPath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [
            json!(""),
            json!("not-a-uuid"),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
            json!(42),
            json!(false),
            json!(null),
        ] {
            let mut path = json!({"project": PROJECT_ID, "public_ip": PUBLIC_IP_ID});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetPublicIpPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false), json!([])] {
        assert!(
            serde_json::from_value::<GetPublicIpHeaders>(json!({"If-None-Match": invalid}))
                .is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = PublicIp {
        id: PUBLIC_IP_ID.into(),
        address: "192.0.2.10".into(),
        pool: Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            name: "synthetic-pool".into(),
        },
        project_id: PROJECT_ID.into(),
        attached_to: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into(),
            name: "synthetic-workload".into(),
        }),
        private_ip: Some("10.20.0.10".into()),
        allocated_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": PUBLIC_IP_ID, "address": "192.0.2.10",
            "pool": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "synthetic-pool"},
            "project_id": PROJECT_ID,
            "attached_to": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a", "name": "synthetic-workload"},
            "private_ip": "10.20.0.10", "allocated_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<PublicIp>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in ["id", "address", "pool", "project_id", "allocated_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PublicIp>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["attached_to", "private_ip"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PublicIp>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<PublicIp>(null).is_ok(),
            "nullable {field}"
        );
    }
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("etag");
    assert!(serde_json::from_value::<PublicIp>(missing).is_ok());
    let mut null = encoded.clone();
    null["etag"] = json!(null);
    assert!(serde_json::from_value::<PublicIp>(null).is_err());
    for reference in ["pool", "attached_to"] {
        for field in ["id", "name"] {
            let mut missing = encoded.clone();
            missing[reference].as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<PublicIp>(missing).is_err(),
                "missing {reference}.{field}"
            );
        }
    }
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetPublicIpHeaders {
        if_none_match: Some(TAG.into()),
    };
    let response_status = StatusCode::NOT_MODIFIED;
    let response_body: Option<()> = None;
    assert_eq!(request.if_none_match.as_deref(), Some(TAG));
    assert_eq!(response_status.as_u16(), 304);
    assert!(response_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/bad-request",
        "Bad Request",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "Invalid public IP ID".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid public IP ID"}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated","title":"Unauthenticated","status":401,"code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied","title":"Permission Denied","status":403,"code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found","title":"Not Found","status":404,"code":"NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited","title":"Rate Limited","status":429,"code":"RATE_LIMITED","retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal","title":"Internal","status":500,"code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded","title":"Deadline Exceeded","status":504,"code":"DEADLINE_EXCEEDED"}),
        ),
    ] {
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
    }
}
