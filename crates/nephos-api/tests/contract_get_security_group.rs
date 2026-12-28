//! Verify getSecurityGroup request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const GROUP_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"security-group-v1\"";

// The viewer-level conditional GET has no request body.
struct GetSecurityGroupRequest {
    method: Method,
    path: GetSecurityGroupPath,
    headers: GetSecurityGroupHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetSecurityGroupPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    group: String,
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
struct GetSecurityGroupHeaders {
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
enum Direction {
    Ingress,
    Egress,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Any,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityRule {
    id: String,
    direction: Direction,
    protocol: Protocol,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    port_from: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    port_to: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    remote_cidr: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    remote_group: Option<Ref>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    description: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityGroup {
    id: String,
    vpc: Ref,
    name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    is_default: bool,
    rules: Vec<SecurityRule>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    used_by: Option<Vec<Ref>>,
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
    let request = GetSecurityGroupRequest {
        method: Method::GET,
        path: GetSecurityGroupPath {
            project: PROJECT_ID.into(),
            group: GROUP_ID.into(),
        },
        headers: GetSecurityGroupHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/security-groups/{}",
            request.path.project, request.path.group
        ),
        format!("/api/v1/projects/{PROJECT_ID}/security-groups/{GROUP_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"project": PROJECT_ID, "group": GROUP_ID}));
    assert_eq!(
        serde_json::from_value::<GetSecurityGroupPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetSecurityGroupHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetSecurityGroupHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for field in ["project", "group"] {
        let mut missing = json!({"project": PROJECT_ID, "group": GROUP_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<GetSecurityGroupPath>(missing).is_err(),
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
            let mut path = json!({"project": PROJECT_ID, "group": GROUP_ID});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetSecurityGroupPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false), json!([])] {
        assert!(
            serde_json::from_value::<GetSecurityGroupHeaders>(json!({"If-None-Match": invalid}))
                .is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = SecurityGroup {
        id: GROUP_ID.into(),
        vpc: Ref {
            id: PROJECT_ID.into(),
            name: "synthetic-vpc".into(),
        },
        name: "synthetic-group".into(),
        description: Some("Synthetic rules".into()),
        is_default: false,
        rules: vec![
            SecurityRule {
                id: GROUP_ID.into(),
                direction: Direction::Ingress,
                protocol: Protocol::Tcp,
                port_from: Some(443),
                port_to: Some(443),
                remote_cidr: Some("192.0.2.0/24".into()),
                remote_group: None,
                description: Some("HTTPS".into()),
            },
            SecurityRule {
                id: PROJECT_ID.into(),
                direction: Direction::Egress,
                protocol: Protocol::Udp,
                port_from: Some(53),
                port_to: Some(53),
                remote_cidr: None,
                remote_group: Some(Ref {
                    id: PROJECT_ID.into(),
                    name: "synthetic-peer".into(),
                }),
                description: None,
            },
        ],
        used_by: Some(vec![Ref {
            id: GROUP_ID.into(),
            name: "synthetic-orb".into(),
        }]),
        created_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": GROUP_ID, "vpc": {"id": PROJECT_ID, "name": "synthetic-vpc"},
            "name": "synthetic-group", "description": "Synthetic rules", "is_default": false,
            "rules": [
                {"id": GROUP_ID, "direction": "ingress", "protocol": "tcp", "port_from": 443, "port_to": 443, "remote_cidr": "192.0.2.0/24", "description": "HTTPS"},
                {"id": PROJECT_ID, "direction": "egress", "protocol": "udp", "port_from": 53, "port_to": 53, "remote_group": {"id": PROJECT_ID, "name": "synthetic-peer"}}
            ],
            "used_by": [{"id": GROUP_ID, "name": "synthetic-orb"}],
            "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<SecurityGroup>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in ["id", "vpc", "name", "is_default", "rules", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "direction", "protocol"] {
        let mut missing = encoded.clone();
        missing["rules"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_err(),
            "missing rule {field}"
        );
    }
    for field in ["used_by", "etag"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<SecurityGroup>(null).is_err(),
            "null {field}"
        );
    }
    for field in [
        "port_from",
        "port_to",
        "remote_cidr",
        "remote_group",
        "description",
    ] {
        let mut nullable = encoded.clone();
        nullable["rules"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<SecurityGroup>(nullable).is_ok(),
            "nullable rule {field}"
        );
    }
    for field in ["id", "name"] {
        for reference in ["vpc", "used_by", "remote_group"] {
            let mut missing = encoded.clone();
            let value = match reference {
                "vpc" => &mut missing["vpc"],
                "used_by" => &mut missing["used_by"][0],
                _ => &mut missing["rules"][1]["remote_group"],
            };
            value.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<SecurityGroup>(missing).is_err(),
                "missing {reference}.{field}"
            );
        }
    }
    for (field, invalid) in [("direction", "sideways"), ("protocol", "unknown")] {
        let mut value = encoded.clone();
        value["rules"][0][field] = json!(invalid);
        assert!(serde_json::from_value::<SecurityGroup>(value).is_err());
    }
    assert!(
        fixture
            .rules
            .iter()
            .flat_map(|rule| [rule.port_from, rule.port_to])
            .flatten()
            .all(|port| (1..=65535).contains(&port))
    );
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetSecurityGroupHeaders {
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
        message: "Invalid security group ID".into(),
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
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid security group ID"}]}),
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
