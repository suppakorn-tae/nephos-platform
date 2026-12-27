//! Verify deleteSubnet request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/projects/{project}/vpcs/{vpc}/subnets/{subnet} is a
// member-level write without a body. If-Match is optional for concurrency.
struct DeleteSubnetRequest {
    method: Method,
    path: String,
    headers: DeleteSubnetHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSubnetHeaders {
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

// Each referenced path parameter is a required UUID string.
#[derive(Debug, PartialEq)]
struct UuidPathId(String);

impl Serialize for UuidPathId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for UuidPathId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
        let groups: Vec<&str> = value.split('-').collect();
        if groups.len() != GROUP_LENGTHS.len()
            || !groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("path id must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteSubnetPath {
    project: UuidPathId,
    vpc: UuidPathId,
    subnet: UuidPathId,
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const SUBNET: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

#[test]
fn delete_subnet_request_matches_contract() {
    let params = DeleteSubnetPath {
        project: UuidPathId(PROJECT.into()),
        vpc: UuidPathId(VPC.into()),
        subnet: UuidPathId(SUBNET.into()),
    };
    let request = DeleteSubnetRequest {
        method: Method::DELETE,
        path: format!(
            "/api/v1/projects/{}/vpcs/{}/subnets/{}",
            params.project.0, params.vpc.0, params.subnet.0
        ),
        headers: DeleteSubnetHeaders {
            if_match: Some("\"subnet-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/subnets/{SUBNET}")
    );
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"subnet-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteSubnetHeaders>(headers).unwrap(),
        request.headers
    );
}

#[test]
fn delete_subnet_path_parameters_match_contract() {
    let params = DeleteSubnetPath {
        project: UuidPathId(PROJECT.into()),
        vpc: UuidPathId(VPC.into()),
        subnet: UuidPathId(SUBNET.into()),
    };
    let encoded = serde_json::to_value(&params).unwrap();
    assert_eq!(
        encoded,
        json!({"project": PROJECT, "vpc": VPC, "subnet": SUBNET})
    );
    assert_eq!(
        serde_json::from_value::<DeleteSubnetPath>(encoded.clone()).unwrap(),
        params
    );
    for field in ["project", "vpc", "subnet"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DeleteSubnetPath>(missing).is_err(),
            "missing {field}"
        );
        for invalid in [
            json!(""),
            json!("not-a-uuid"),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
            json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
            json!(42),
            json!(false),
            json!(null),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid.clone();
            assert!(
                serde_json::from_value::<DeleteSubnetPath>(value).is_err(),
                "invalid {field}: {invalid}"
            );
        }
    }
    assert!(serde_json::from_value::<DeleteSubnetPath>(json!(null)).is_err());
}

#[test]
fn delete_subnet_if_match_matches_contract() {
    // IfMatch is optional and has no pattern or minimum length; a stale tag yields 412.
    assert_eq!(
        serde_json::from_value::<DeleteSubnetHeaders>(json!({})).unwrap(),
        DeleteSubnetHeaders { if_match: None }
    );
    assert_eq!(
        serde_json::to_value(DeleteSubnetHeaders { if_match: None }).unwrap(),
        json!({})
    );
    for value in ["", "not-an-etag", "*"] {
        assert!(serde_json::from_value::<DeleteSubnetHeaders>(json!({"If-Match": value})).is_ok());
    }
    for invalid in [json!(42), json!(false), json!(null)] {
        assert!(
            serde_json::from_value::<DeleteSubnetHeaders>(json!({"If-Match": invalid})).is_err()
        );
    }
}

#[test]
fn delete_subnet_success_response_matches_contract() {
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn delete_subnet_problem_responses_match_contract() {
    // One representative code for each declared response, including both
    // statuses described by the default server error response.
    for (status, code, problem_type, title, expected_code) in [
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
        let uri = format!("https://nephos.dev/problems/{problem_type}");
        let mut fixture = Problem::new(&uri, title, status, code);
        if status == StatusCode::BAD_REQUEST {
            fixture.violations = Some(vec![Violation {
                field: None,
                code: ErrorCode::InvalidArgument,
                message: "Expected a UUID subnet id.".into(),
                limit: None,
                requested: None,
                used: None,
            }]);
        }
        if status == StatusCode::CONFLICT {
            fixture.detail = Some("The subnet still has interfaces and cannot be deleted.".into());
        }
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": expected_code});
        if fixture.violations.is_some() {
            expected["violations"] =
                json!([{ "code": "INVALID_ARGUMENT", "message": "Expected a UUID subnet id." }]);
        }
        if fixture.detail.is_some() {
            expected["detail"] = json!("The subnet still has interfaces and cannot be deleted.");
        }
        if fixture.retry_after_s.is_some() {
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
            ("code", json!(42)),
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
