//! Verify getVpc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const TAG: &str = "\"vpc-v1\"";

// The viewer-level conditional GET has no request body.
struct GetVpcRequest {
    method: Method,
    path: GetVpcPath,
    headers: GetVpcHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetVpcPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vpc: String,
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
struct GetVpcHeaders {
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
enum VpcState {
    RecordOnly,
    Active,
    InConflict,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Vpc {
    id: String,
    project_id: String,
    name: String,
    cidr: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vni: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_default: Option<bool>,
    state: VpcState,
    owner_project: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    shared_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    peered_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    subnet_count: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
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
    let request = GetVpcRequest {
        method: Method::GET,
        path: GetVpcPath {
            project: PROJECT_ID.into(),
            vpc: VPC_ID.into(),
        },
        headers: GetVpcHeaders {
            if_none_match: Some(TAG.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/vpcs/{}",
            request.path.project, request.path.vpc
        ),
        format!("/api/v1/projects/{PROJECT_ID}/vpcs/{VPC_ID}")
    );
    assert!(request.body.is_none());
    let path = serde_json::to_value(&request.path).unwrap();
    assert_eq!(path, json!({"project": PROJECT_ID, "vpc": VPC_ID}));
    assert_eq!(
        serde_json::from_value::<GetVpcPath>(path).unwrap(),
        request.path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": TAG}));
    assert_eq!(
        serde_json::from_value::<GetVpcHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetVpcHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
}

#[test]
fn invalid_request_parameters_are_rejected() {
    for field in ["project", "vpc"] {
        let mut missing = json!({"project": PROJECT_ID, "vpc": VPC_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<GetVpcPath>(missing).is_err(),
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
            let mut path = json!({"project": PROJECT_ID, "vpc": VPC_ID});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<GetVpcPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
    // IfNoneMatch specifies a string, without a stricter tag pattern.
    for invalid in [json!(42), json!(null), json!(false), json!([])] {
        assert!(
            serde_json::from_value::<GetVpcHeaders>(json!({"If-None-Match": invalid})).is_err()
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = Vpc {
        id: VPC_ID.into(),
        project_id: PROJECT_ID.into(),
        name: "synthetic-vpc".into(),
        cidr: "10.20.0.0/16".into(),
        vni: Some(1234),
        is_default: Some(true),
        state: VpcState::Active,
        owner_project: Ref {
            id: PROJECT_ID.into(),
            name: "synthetic-project".into(),
        },
        shared_with: Some(vec![]),
        peered_with: Some(vec![]),
        subnet_count: Some(1),
        created_by: Some(Ref {
            id: VPC_ID.into(),
            name: "synthetic-user".into(),
        }),
        created_at: "2026-12-19T08:22:00Z".into(),
        etag: Some(TAG.into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": VPC_ID, "project_id": PROJECT_ID, "name": "synthetic-vpc", "cidr": "10.20.0.0/16",
            "vni": 1234, "is_default": true, "state": "active",
            "owner_project": {"id": PROJECT_ID, "name": "synthetic-project"},
            "shared_with": [], "peered_with": [], "subnet_count": 1,
            "created_by": {"id": VPC_ID, "name": "synthetic-user"},
            "created_at": "2026-12-19T08:22:00Z", "etag": TAG
        })
    );
    assert_eq!(
        serde_json::from_value::<Vpc>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(axum::http::HeaderValue::from_str(TAG).unwrap(), TAG);
    for field in [
        "id",
        "project_id",
        "name",
        "cidr",
        "state",
        "owner_project",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "vni",
        "is_default",
        "shared_with",
        "peered_with",
        "subnet_count",
        "etag",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_ok(),
            "optional {field}"
        );
        let mut null = encoded.clone();
        null[field] = json!(null);
        assert!(serde_json::from_value::<Vpc>(null).is_err(), "null {field}");
    }
    let mut nullable = encoded.clone();
    nullable["created_by"] = json!(null);
    assert!(serde_json::from_value::<Vpc>(nullable).is_ok());
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("created_by");
    assert!(serde_json::from_value::<Vpc>(missing).is_ok());
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["owner_project"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<Vpc>(missing).is_err(),
            "missing owner_project.{field}"
        );
    }
    let mut invalid = encoded;
    invalid["state"] = json!("unknown");
    assert!(serde_json::from_value::<Vpc>(invalid).is_err());
}

#[test]
fn matching_tag_returns_not_modified_without_body() {
    let request = GetVpcHeaders {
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
        message: "Invalid VPC ID".into(),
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
            json!({"type":"https://nephos.dev/problems/bad-request","title":"Bad Request","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid VPC ID"}]}),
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
