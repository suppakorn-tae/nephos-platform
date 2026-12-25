//! Verify removeMember request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/projects/{project}/members/{account} removes one account from
// a project. It carries the project and account ids as required UUID path
// parameters, declares no headers and no request body, and its role floor is
// owner (x-min-role: owner, x-write: true).
struct RemoveMemberRequest {
    method: Method,
    path: String,
    headers: RemoveMemberHeaders,
    body: Option<()>,
}

// The contract declares no headers for removeMember (unlike deleteProject's
// If-Match or addMember's Idempotency-Key), so the mirror stays empty.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RemoveMemberHeaders {}

// The project path parameter is a string in uuid format
// (components/parameters/ProjectId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct ProjectId(String);

impl Serialize for ProjectId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ProjectId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("project must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The account path parameter is a string in uuid format
// (components/parameters/AccountId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct AccountId(String);

impl Serialize for AccountId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for AccountId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("account must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"project": <uuid>, "account": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RemoveMemberPath {
    project: ProjectId,
    account: AccountId,
}

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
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

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// A distinct synthetic account id for the member being removed.
const ACCOUNT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

#[test]
fn remove_member_request_matches_contract() {
    let path_params = RemoveMemberPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
        account: AccountId(ACCOUNT_EXAMPLE.into()),
    };
    let request = RemoveMemberRequest {
        method: Method::DELETE,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/members/{ACCOUNT_EXAMPLE}"),
        headers: RemoveMemberHeaders {},
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/members/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09"
    );
    // The operation has no request body.
    assert!(request.body.is_none());
    // The rendered path carries both typed parameters under the /api/v1 prefix.
    assert!(
        request
            .path
            .starts_with(&format!("/api/v1/projects/{}", path_params.project.0))
    );
    assert!(
        request
            .path
            .contains(&format!("/members/{}", path_params.account.0))
    );

    // The contract declares no headers, so the header mirror is an empty object.
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({}));
    assert_eq!(
        serde_json::from_value::<RemoveMemberHeaders>(headers).unwrap(),
        request.headers
    );
}

#[test]
fn remove_member_path_parameters_match_contract() {
    let path_params = RemoveMemberPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
        account: AccountId(ACCOUNT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(
        encoded,
        json!({"project": PROJECT_EXAMPLE, "account": ACCOUNT_EXAMPLE})
    );
    assert_eq!(
        serde_json::from_value::<RemoveMemberPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project and account are both required path parameters.
    for field in ["project", "account"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<RemoveMemberPath>(missing).is_err(),
            "missing {field}"
        );
    }
    // Only UUID strings are valid ids; wrong types and malformed ids fail.
    for (field, invalid) in [
        ("project", json!("not-a-uuid")),
        ("project", json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0")),
        ("project", json!("0193e0a47c1e7b2a9f613c2d8e4a1b07")),
        ("project", json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07")),
        ("project", json!(42)),
        ("project", json!(false)),
        ("project", json!(null)),
        ("account", json!("not-a-uuid")),
        ("account", json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0")),
        ("account", json!("0193e0a47c1e7b2a9f613c2d8e4a1b09")),
        ("account", json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b09")),
        ("account", json!(42)),
        ("account", json!(false)),
        ("account", json!(null)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid.clone();
        assert!(
            serde_json::from_value::<RemoveMemberPath>(value).is_err(),
            "invalid {field} {invalid}"
        );
    }
    assert!(serde_json::from_value::<RemoveMemberPath>(json!(null)).is_err());
}

#[test]
fn remove_member_success_response_matches_contract() {
    // 204 No Content ("Done."): the operation returns no body on success.
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn remove_member_problem_responses_match_contract() {
    // Without a valid session the removal is unauthorized; a caller below the
    // owner role floor (or with a mismatched CSRF token on this write) is
    // forbidden; a project or membership that does not exist or is not visible
    // to the caller is not found; the account is the project's last owner; the
    // operation is rate limited.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("The account is the project's last owner and cannot be removed.".into());
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);

    for (fixture, expected) in [
        (
            unauthorized,
            json!({
                "type": "https://nephos.dev/problems/unauthenticated",
                "title": "Unauthenticated",
                "status": 401,
                "code": "UNAUTHENTICATED"
            }),
        ),
        (
            forbidden,
            json!({
                "type": "https://nephos.dev/problems/permission-denied",
                "title": "Permission Denied",
                "status": 403,
                "code": "PERMISSION_DENIED"
            }),
        ),
        (
            not_found,
            json!({
                "type": "https://nephos.dev/problems/not-found",
                "title": "Not Found",
                "status": 404,
                "code": "NOT_FOUND"
            }),
        ),
        (
            conflict,
            json!({
                "type": "https://nephos.dev/problems/conflict",
                "title": "Conflict",
                "status": 409,
                "code": "CONFLICT",
                "detail": "The account is the project's last owner and cannot be removed."
            }),
        ),
        (
            rate_limited,
            json!({
                "type": "https://nephos.dev/problems/rate-limited",
                "title": "Rate Limited",
                "status": 429,
                "code": "RATE_LIMITED",
                "retry_after_s": 30
            }),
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

    // retry_after_s is optional but must be an integer when present.
    let invalid_retry_after = json!({
        "type": "https://nephos.dev/problems/rate-limited",
        "title": "Rate Limited",
        "status": 429,
        "code": "RATE_LIMITED",
        "retry_after_s": "30"
    });
    assert!(serde_json::from_value::<Problem>(invalid_retry_after).is_err());
}
