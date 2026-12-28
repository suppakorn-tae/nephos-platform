//! Verify getVirtualIp request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VIP_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"virtual-ip-v1\"";

// The viewer-level conditional GET has no request body.
struct GetVirtualIpRequest {
    method: Method,
    path: GetVirtualIpPath,
    headers: GetVirtualIpHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetVirtualIpPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vip: String,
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
struct GetVirtualIpHeaders {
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
#[serde(rename_all = "snake_case")]
enum State {
    Held,
    Unheld,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VirtualIp {
    id: String,
    subnet: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vpc: Option<Ref>,
    name: String,
    address: String,
    allowed: Vec<Ref>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    holder: Option<Ref>,
    state: State,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    holder_reported_at: Option<String>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = GetVirtualIpRequest {
        method: Method::GET,
        path: GetVirtualIpPath {
            project: PROJECT_ID.into(),
            vip: VIP_ID.into(),
        },
        headers: GetVirtualIpHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/virtual-ips/{}",
            request.path.project, request.path.vip
        ),
        format!("/api/v1/projects/{PROJECT_ID}/virtual-ips/{VIP_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"project": PROJECT_ID, "vip": VIP_ID}));
    assert_eq!(
        serde_json::from_value::<GetVirtualIpPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetVirtualIpHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetVirtualIpHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for field in ["project", "vip"] {
        let mut missing = json!({"project": PROJECT_ID, "vip": VIP_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<GetVirtualIpPath>(missing).is_err(),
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
            let mut path = json!({"project": PROJECT_ID, "vip": VIP_ID});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetVirtualIpPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false), json!([])] {
        assert!(
            serde_json::from_value::<GetVirtualIpHeaders>(json!({"If-None-Match": invalid}))
                .is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = VirtualIp {
        id: VIP_ID.into(),
        subnet: Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            name: "synthetic-subnet".into(),
        },
        vpc: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into(),
            name: "synthetic-vpc".into(),
        }),
        name: "synthetic-vip".into(),
        address: "192.0.2.10".into(),
        allowed: vec![Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0b".into(),
            name: "synthetic-workload".into(),
        }],
        holder: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0b".into(),
            name: "synthetic-workload".into(),
        }),
        state: State::Held,
        holder_reported_at: Some("2026-12-19T08:23:00Z".into()),
        created_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": VIP_ID,
            "subnet": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "synthetic-subnet"},
            "vpc": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a", "name": "synthetic-vpc"},
            "name": "synthetic-vip", "address": "192.0.2.10",
            "allowed": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0b", "name": "synthetic-workload"}],
            "holder": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0b", "name": "synthetic-workload"},
            "state": "held", "holder_reported_at": "2026-12-19T08:23:00Z",
            "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<VirtualIp>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in [
        "id",
        "subnet",
        "name",
        "address",
        "allowed",
        "state",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["holder", "holder_reported_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<VirtualIp>(null).is_ok(),
            "nullable {field}"
        );
    }
    for field in ["vpc", "etag"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<VirtualIp>(null).is_err(),
            "non-null {field}"
        );
    }
    for reference in ["subnet", "vpc", "holder"] {
        for field in ["id", "name"] {
            let mut missing = encoded.clone();
            missing[reference].as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<VirtualIp>(missing).is_err(),
                "missing {reference}.{field}"
            );
        }
    }
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["allowed"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VirtualIp>(missing).is_err(),
            "missing allowed item {field}"
        );
    }
    let mut invalid = encoded.clone();
    invalid["state"] = json!("unknown");
    assert!(serde_json::from_value::<VirtualIp>(invalid).is_err());
    let mut unheld = encoded;
    unheld["state"] = json!("unheld");
    unheld["holder"] = json!(null);
    assert!(serde_json::from_value::<VirtualIp>(unheld).is_ok());
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetVirtualIpHeaders {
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
        message: "Invalid virtual IP ID".into(),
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
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid virtual IP ID"}]}),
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
