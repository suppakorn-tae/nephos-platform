//! Verify deleteVpc request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// This member-role write deletes a VPC in its owner project, with no request body.
struct DeleteVpcRequest {
    method: Method,
    path: String,
    headers: DeleteVpcHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteVpcHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// ProjectId and VpcId are both required UUID strings in the contract.
#[derive(Debug, PartialEq)]
struct ResourceId(String);

impl Serialize for ResourceId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ResourceId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("resource id must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteVpcPath {
    project: ResourceId,
    vpc: ResourceId,
}

fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

#[test]
fn delete_vpc_request_matches_contract() {
    let path_params = DeleteVpcPath {
        project: ResourceId(PROJECT_EXAMPLE.into()),
        vpc: ResourceId(VPC_EXAMPLE.into()),
    };
    let request = DeleteVpcRequest {
        method: Method::DELETE,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/vpcs/{VPC_EXAMPLE}"),
        headers: DeleteVpcHeaders {
            if_match: Some("\"vpc-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        format!(
            "/api/v1/projects/{}/vpcs/{}",
            path_params.project.0, path_params.vpc.0
        )
    );
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"vpc-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteVpcHeaders>(headers).unwrap(),
        request.headers
    );
}

#[test]
fn delete_vpc_if_match_matches_contract() {
    // IfMatch is optional and has no pattern; stale supplied tags yield 412.
    assert_eq!(
        serde_json::to_value(DeleteVpcHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<DeleteVpcHeaders>(json!({})).unwrap(),
        DeleteVpcHeaders { if_match: None }
    );
    assert!(serde_json::from_value::<DeleteVpcHeaders>(json!({"If-Match": ""})).is_ok());
    assert!(serde_json::from_value::<DeleteVpcHeaders>(json!({"If-Match": 42})).is_err());
    assert!(serde_json::from_value::<DeleteVpcHeaders>(json!({"If-Match": null})).is_err());
}

#[test]
fn delete_vpc_path_parameters_match_contract() {
    let path_params = DeleteVpcPath {
        project: ResourceId(PROJECT_EXAMPLE.into()),
        vpc: ResourceId(VPC_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(
        encoded,
        json!({"project": PROJECT_EXAMPLE, "vpc": VPC_EXAMPLE})
    );
    assert_eq!(
        serde_json::from_value::<DeleteVpcPath>(encoded.clone()).unwrap(),
        path_params
    );
    for field in ["project", "vpc"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DeleteVpcPath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [
            json!(""),
            json!("not-a-uuid"),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
            json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
            json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
            json!(42),
            json!(false),
            json!(null),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid.clone();
            assert!(
                serde_json::from_value::<DeleteVpcPath>(value).is_err(),
                "invalid {field}: {invalid}"
            );
        }
    }
    assert!(serde_json::from_value::<DeleteVpcPath>(json!(null)).is_err());
}

#[test]
fn delete_vpc_success_response_matches_contract() {
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn delete_vpc_problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "The VPC id must be a UUID.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    // Workloads using the VPC prevent deletion; a stale If-Match has its own 412.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::ResourceInUse,
    );
    conflict.detail = Some("The VPC is used by a workload and cannot be deleted.".into());
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let mut unavailable = Problem::new(
        "https://nephos.dev/problems/unavailable",
        "Unavailable",
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::Unavailable,
    );
    unavailable.retry_after_s = Some(30);

    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/invalid-argument", "title":"Invalid Argument", "status":400, "code":"INVALID_ARGUMENT", "violations":[{"code":"INVALID_ARGUMENT", "message":"The VPC id must be a UUID."}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated", "title":"Unauthenticated", "status":401, "code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied", "title":"Permission Denied", "status":403, "code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found", "title":"Not Found", "status":404, "code":"NOT_FOUND"}),
        ),
        (
            conflict,
            json!({"type":"https://nephos.dev/problems/conflict", "title":"Conflict", "status":409, "code":"RESOURCE_IN_USE", "detail":"The VPC is used by a workload and cannot be deleted."}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/precondition-failed",
                "Precondition Failed",
                StatusCode::PRECONDITION_FAILED,
                ErrorCode::PreconditionFailed,
            ),
            json!({"type":"https://nephos.dev/problems/precondition-failed", "title":"Precondition Failed", "status":412, "code":"PRECONDITION_FAILED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/failed-precondition",
                "Unprocessable",
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::FailedPrecondition,
            ),
            json!({"type":"https://nephos.dev/problems/failed-precondition", "title":"Unprocessable", "status":422, "code":"FAILED_PRECONDITION"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":30}),
        ),
        (
            unavailable,
            json!({"type":"https://nephos.dev/problems/unavailable", "title":"Unavailable", "status":503, "code":"UNAVAILABLE", "retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal", "title":"Internal", "status":500, "code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded", "title":"Deadline Exceeded", "status":504, "code":"DEADLINE_EXCEEDED"}),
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
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("404")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    assert!(serde_json::from_value::<Problem>(json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":"30"})).is_err());
}
