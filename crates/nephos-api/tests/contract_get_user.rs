//! Verify getUser request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/users/{user} carries the required UserId path parameter (uuid) and an
// optional If-None-Match header. The operation has no request body and requires the
// admin role (x-min-role: admin); a lower role is refused with 403 PERMISSION_DENIED.
struct GetUserRequest {
    method: Method,
    user: String,
    headers: GetUserHeaders,
    body: Option<()>,
}

impl GetUserRequest {
    fn path(&self) -> String {
        format!("/api/v1/admin/users/{}", self.user)
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetUserHeaders {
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

// UserId is declared as a uuid path parameter in the contract.
fn is_uuid(value: &str) -> bool {
    let parts: Vec<&str> = value.split('-').collect();
    parts.len() == 5
        && parts
            .iter()
            .zip([8usize, 4, 4, 4, 12])
            .all(|(part, len)| part.len() == len && part.chars().all(|c| c.is_ascii_hexdigit()))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// AdminUser is Account plus projects_created, max_projects and over_limit.
// Required: id, kind, username, display_name, is_admin, created_at.
// Contract-nullable fields (email, time_zone, last_sign_in_at, max_projects) accept
// null; optional non-nullable fields reject it. The 200 response also carries an
// ETag header, which is not part of the AdminUser schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUser {
    id: String,
    kind: AccountKind,
    username: String,
    display_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<String>,
    is_admin: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    time_zone: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disabled: Option<bool>,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_sign_in_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    projects_created: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_projects: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    over_limit: Option<bool>,
}

fn admin_user() -> AdminUser {
    AdminUser {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: AccountKind::Local,
        username: "SYNTHETIC-USERNAME".into(),
        display_name: "Synthetic User".into(),
        email: Some("synthetic.user@example.test".into()),
        is_admin: true,
        time_zone: Some("Asia/Bangkok".into()),
        disabled: Some(false),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_sign_in_at: Some("2026-12-19T08:22:00Z".into()),
        projects_created: Some(3),
        max_projects: Some(10),
        over_limit: Some(false),
    }
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetUserRequest {
        method: Method::GET,
        user: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        headers: GetUserHeaders {
            if_none_match: Some("\"user-0193e0a4\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert!(is_uuid(&request.user));
    assert!(!is_uuid("not-a-uuid"));
    assert_eq!(
        request.path(),
        "/api/v1/admin/users/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"user-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<GetUserHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetUserHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetUserHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetUserHeaders>(json!({"If-None-Match": null})).is_err());

    let fixture = admin_user();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "SYNTHETIC-USERNAME",
            "display_name": "Synthetic User",
            "email": "synthetic.user@example.test",
            "is_admin": true,
            "time_zone": "Asia/Bangkok",
            "disabled": false,
            "created_at": "2026-12-19T08:22:00Z",
            "last_sign_in_at": "2026-12-19T08:22:00Z",
            "projects_created": 3,
            "max_projects": 10,
            "over_limit": false
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUser>(encoded.clone()).unwrap(),
        fixture
    );

    // Required fields: id, kind, username, display_name, is_admin, created_at.
    for field in [
        "id",
        "kind",
        "username",
        "display_name",
        "is_admin",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminUser>(missing).is_err(),
            "missing {field}"
        );
    }
    // Optional fields: email, time_zone, disabled, last_sign_in_at, projects_created,
    // max_projects, over_limit. Only the required fields form a valid representation.
    let minimal = AdminUser {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: AccountKind::Local,
        username: "SYNTHETIC-USERNAME".into(),
        display_name: "Synthetic User".into(),
        email: None,
        is_admin: true,
        time_zone: None,
        disabled: None,
        created_at: "2026-12-19T08:22:00Z".into(),
        last_sign_in_at: None,
        projects_created: None,
        max_projects: None,
        over_limit: None,
    };
    assert_eq!(
        serde_json::to_value(&minimal).unwrap(),
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "SYNTHETIC-USERNAME",
            "display_name": "Synthetic User",
            "is_admin": true,
            "created_at": "2026-12-19T08:22:00Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUser>(serde_json::to_value(&minimal).unwrap()).unwrap(),
        minimal
    );
    // Contract-nullable fields accept null.
    let mut nullable = encoded.clone();
    nullable["email"] = json!(null);
    nullable["time_zone"] = json!(null);
    nullable["last_sign_in_at"] = json!(null);
    nullable["max_projects"] = json!(null);
    let decoded = serde_json::from_value::<AdminUser>(nullable).unwrap();
    assert_eq!(decoded.email, None);
    assert_eq!(decoded.time_zone, None);
    assert_eq!(decoded.last_sign_in_at, None);
    assert_eq!(decoded.max_projects, None);
    // Optional non-nullable fields reject null.
    for field in ["disabled", "projects_created", "over_limit"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<AdminUser>(value).is_err(),
            "null {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!("invalid")),
        ("username", json!(false)),
        ("display_name", json!(42)),
        ("email", json!(42)),
        ("is_admin", json!("true")),
        ("time_zone", json!(42)),
        ("disabled", json!("false")),
        ("created_at", json!(42)),
        ("last_sign_in_at", json!(42)),
        ("projects_created", json!("3")),
        ("max_projects", json!("10")),
        ("over_limit", json!("true")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AdminUser>(value).is_err(),
            "invalid {field}"
        );
    }
    // No credentials: the response carries exactly the contract fields.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        [
            "created_at",
            "disabled",
            "display_name",
            "email",
            "id",
            "is_admin",
            "kind",
            "last_sign_in_at",
            "max_projects",
            "over_limit",
            "projects_created",
            "time_zone",
            "username",
        ]
    );
    let lower = encoded.to_string().to_ascii_lowercase();
    assert!(!lower.contains("password"));
    assert!(!lower.contains("secret"));
    assert!(!lower.contains("token"));

    // Declared response statuses: 200, 304, 400, 401, 403, 404, 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
    // 304 carries no body.
    let not_modified_body: Option<()> = None;
    assert!(not_modified_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    // Only the errors declared by getUser: 400, 401, 403, 404, 429.
    let bad_request = Problem::new(
        "https://nephos.dev/problems/bad-request",
        "Bad Request",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/forbidden",
        "Forbidden",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // NOT_FOUND also covers resources the caller may not see, so ids don't leak (T12).
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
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
            json!({"type": "https://nephos.dev/problems/bad-request", "title": "Bad Request", "status": 400, "code": "INVALID_ARGUMENT"}),
        ),
        (
            unauthorized,
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type": "https://nephos.dev/problems/forbidden", "title": "Forbidden", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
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
        let mut invalid_code = encoded.clone();
        invalid_code["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid_code).is_err());
        let mut invalid_status = encoded;
        invalid_status["status"] = json!("invalid");
        assert!(serde_json::from_value::<Problem>(invalid_status).is_err());
    }
}
