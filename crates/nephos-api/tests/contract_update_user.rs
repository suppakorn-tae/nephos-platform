//! Verify updateUser request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// PATCH /api/v1/admin/users/{user} carries the account id as a required UUID
// path parameter (components/parameters/UserId) and an optional If-Match
// header (components/parameters/IfMatch) for optimistic concurrency. The
// requestBody is required and sent as application/merge-patch+json. The role
// floor is admin (x-min-role) and the operation does not declare
// Idempotency-Key.
struct UpdateUserRequest {
    method: Method,
    path: String,
    headers: UpdateUserHeaders,
    body: AdminUserUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateUserHeaders {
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

// The UserId path parameter is a string in uuid format
// (components/parameters/UserId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct UserId(String);

impl Serialize for UserId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for UserId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("user must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"user": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateUserPath {
    user: UserId,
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

// AdminUserUpdate is a JSON Merge Patch: every property is optional and null
// removes or resets the field. email and max_projects are contract-nullable
// (max_projects null = the system default, D-66); display_name, is_admin and
// disabled are non-nullable. There is no password property: resetting a
// password is resetUserPassword (POST /admin/users/{user}/password).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUserUpdate {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    display_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_admin: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_projects: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disabled: Option<bool>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// AdminUser composes Account with projects_created, max_projects and
// over_limit. id, kind, username, display_name, is_admin and created_at are
// required. email, time_zone, last_sign_in_at and max_projects are nullable;
// disabled, projects_created and over_limit are optional non-nullable
// properties.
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

// The contract's synthetic example for the UserId parameter.
const USER_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn update_user_request_matches_contract() {
    let request = UpdateUserRequest {
        method: Method::PATCH,
        path: format!("/api/v1/admin/users/{USER_EXAMPLE}"),
        headers: UpdateUserHeaders {
            if_match: Some("\"user-v1\"".into()),
        },
        body: AdminUserUpdate {
            display_name: Some("Synthetic User".into()),
            email: Some("synthetic.user@example.test".into()),
            is_admin: None,
            max_projects: Some(5),
            disabled: None,
        },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(
        request.path,
        "/api/v1/admin/users/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );

    // The typed request keeps the resolved path, the headers and the
    // merge-patch body as separate parts; the path template mirror renders
    // {"user": <uuid>} under the /api/v1 prefix.
    let path_params = UpdateUserPath {
        user: UserId(USER_EXAMPLE.into()),
    };
    assert!(request.path.ends_with(&path_params.user.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"user-v1\""}));
    assert_eq!(
        serde_json::from_value::<UpdateUserHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(UpdateUserHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<UpdateUserHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<UpdateUserHeaders>(json!({"If-Match": null})).is_err());
    assert!(serde_json::from_value::<UpdateUserHeaders>(json!({"If-Match": 42})).is_err());

    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({
            "display_name": "Synthetic User",
            "email": "synthetic.user@example.test",
            "max_projects": 5
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUserUpdate>(body.clone()).unwrap(),
        request.body
    );
    // AdminUserUpdate has no required properties; an empty merge patch and
    // null resets are valid, while the body itself must be an object.
    assert!(serde_json::from_value::<AdminUserUpdate>(json!({})).is_ok());
    assert!(serde_json::from_value::<AdminUserUpdate>(json!(null)).is_err());
    let removed =
        serde_json::from_value::<AdminUserUpdate>(json!({"email": null, "max_projects": null}))
            .unwrap();
    assert_eq!(removed.email, None);
    assert_eq!(removed.max_projects, None);
    for (field, invalid) in [
        ("display_name", json!(42)),
        ("email", json!(42)),
        ("is_admin", json!("true")),
        ("max_projects", json!("five")),
        ("disabled", json!("false")),
    ] {
        assert!(
            serde_json::from_value::<AdminUserUpdate>(json!({field: invalid})).is_err(),
            "invalid {field}"
        );
    }
    // display_name, is_admin and disabled are non-nullable; email and
    // max_projects accept null (RFC 7396 reset).
    for field in ["display_name", "is_admin", "disabled"] {
        assert!(
            serde_json::from_value::<AdminUserUpdate>(json!({field: null})).is_err(),
            "null {field}"
        );
    }
    assert!(
        serde_json::from_value::<AdminUserUpdate>(json!({
            "email": null,
            "max_projects": null
        }))
        .is_ok()
    );
}

#[test]
fn update_user_path_parameter_matches_contract() {
    let path_params = UpdateUserPath {
        user: UserId(USER_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"user": USER_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<UpdateUserPath>(encoded.clone()).unwrap(),
        path_params
    );
    // user is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("user");
    assert!(serde_json::from_value::<UpdateUserPath>(missing).is_err());
    // Only a UUID string is a valid user id; wrong types and malformed ids fail.
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["user"] = invalid.clone();
        assert!(
            serde_json::from_value::<UpdateUserPath>(value).is_err(),
            "invalid user {invalid}"
        );
    }
    assert!(serde_json::from_value::<UpdateUserPath>(json!(null)).is_err());
}

#[test]
fn update_user_success_response_matches_contract() {
    // The 200 response carries the updated AdminUser and a fresh ETag header
    // (a strong ETag quoted string), which the next write sends back as
    // If-Match.
    let fixture = AdminUser {
        id: USER_EXAMPLE.into(),
        kind: AccountKind::Local,
        username: "SYNTHETIC-USER".into(),
        display_name: "Synthetic User".into(),
        email: Some("synthetic.user@example.test".into()),
        is_admin: true,
        time_zone: Some("Asia/Bangkok".into()),
        disabled: Some(false),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_sign_in_at: Some("2026-12-19T08:22:00Z".into()),
        projects_created: Some(2),
        max_projects: Some(5),
        over_limit: Some(false),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "SYNTHETIC-USER",
            "display_name": "Synthetic User",
            "email": "synthetic.user@example.test",
            "is_admin": true,
            "time_zone": "Asia/Bangkok",
            "disabled": false,
            "created_at": "2026-12-19T08:22:00Z",
            "last_sign_in_at": "2026-12-19T08:22:00Z",
            "projects_created": 2,
            "max_projects": 5,
            "over_limit": false
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUser>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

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
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!("invalid")),
        ("username", json!(42)),
        ("display_name", json!(false)),
        ("email", json!(42)),
        ("is_admin", json!("true")),
        ("time_zone", json!(42)),
        ("disabled", json!("false")),
        ("created_at", json!(42)),
        ("last_sign_in_at", json!(42)),
        ("projects_created", json!("two")),
        ("max_projects", json!("five")),
        ("over_limit", json!("false")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AdminUser>(value).is_err(),
            "invalid {field}"
        );
    }
    // email, time_zone, last_sign_in_at and max_projects are nullable; the
    // fixture also deserializes with an explicit null for each of them.
    assert!(
        serde_json::from_value::<AdminUser>(json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "SYNTHETIC-USER",
            "display_name": "Synthetic User",
            "is_admin": true,
            "created_at": "2026-12-19T08:22:00Z",
            "email": null,
            "time_zone": null,
            "last_sign_in_at": null,
            "max_projects": null
        }))
        .is_ok()
    );
    for field in ["disabled", "projects_created", "over_limit"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<AdminUser>(value).is_err(),
            "null {field}"
        );
    }

    // Only the required fields are enough; optional properties may be omitted.
    let minimal = AdminUser {
        id: USER_EXAMPLE.into(),
        kind: AccountKind::Local,
        username: "SYNTHETIC-USER".into(),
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
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "local",
            "username": "SYNTHETIC-USER",
            "display_name": "Synthetic User",
            "is_admin": true,
            "created_at": "2026-12-19T08:22:00Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUser>(minimal_encoded).unwrap(),
        minimal
    );

    // The response carries account data only: neither the request nor the
    // response fixture has a password property (password reset is a separate
    // operation) and no serialized value contains credential material.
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
            "username"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn update_user_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 412, 422, 429, 503 and
    // a default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 404, 409, 422 and 429 only.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks the admin role (T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: the user does not exist or is not visible to the caller, so ids
    // don't leak (T12).
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    // 409: CONFLICT, e.g. an administrator editing their own account into a
    // state that would lock them out.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("An administrator cannot disable or demote their own account.".into());
    // 422: QUOTA_EXCEEDED, the request is well formed but the new project
    // limit breaks a rule (below the projects already created).
    let mut unprocessable = Problem::new(
        "https://nephos.dev/problems/quota-exceeded",
        "Quota Exceeded",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::QuotaExceeded,
    );
    unprocessable.detail =
        Some("The project limit cannot be below the number of projects already created.".into());
    // 429: RATE_LIMITED with a retry hint.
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
                "detail": "An administrator cannot disable or demote their own account."
            }),
        ),
        (
            unprocessable,
            json!({
                "type": "https://nephos.dev/problems/quota-exceeded",
                "title": "Quota Exceeded",
                "status": 422,
                "code": "QUOTA_EXCEEDED",
                "detail": "The project limit cannot be below the number of projects already created."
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
            ("status", json!("invalid")),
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
