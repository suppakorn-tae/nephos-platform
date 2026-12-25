//! Verify createUser request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// POST /admin/users has no path parameters. The operation requires the admin
// role (x-min-role: admin) and declares the Idempotency-Key header without a
// required marker, so the typed mirror keeps it optional.
struct CreateUserRequest {
    method: Method,
    path: &'static str,
    headers: CreateUserHeaders,
    body: AdminUserCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateUserHeaders {
    // The contract describes the value as a client-made unique key (UUID);
    // the fixture uses an obviously synthetic placeholder.
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// username, display_name and password are required. email and is_admin are
// optional non-nullable properties; is_admin defaults to false. max_projects
// is a nullable integer. password is write-only, so it appears only in the
// request mirror, never in a response.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUserCreate {
    username: String,
    display_name: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    email: Option<String>,
    password: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_admin: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_projects: Option<i64>,
}

// AdminUser composes Account with projects_created, max_projects and
// over_limit. id, kind, username, display_name, is_admin and created_at are
// required. email, time_zone, last_sign_in_at and max_projects are nullable;
// disabled, projects_created and over_limit are optional non-nullable
// properties.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUser {
    id: String,
    kind: String,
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

#[test]
fn create_user_request_matches_contract() {
    let request = CreateUserRequest {
        method: Method::POST,
        path: "/api/v1/admin/users",
        headers: CreateUserHeaders {
            idempotency_key: Some("SYNTHETIC-IDEMPOTENCY-KEY".into()),
        },
        body: AdminUserCreate {
            username: "SYNTHETIC-USER".into(),
            display_name: "Synthetic User".into(),
            email: Some("synthetic-user@example.test".into()),
            // Synthetic placeholder only; never a realistic credential.
            password: "SYNTHETIC-PASSWORD-NOT-A-REAL-SECRET-0123456789".into(),
            is_admin: Some(false),
            max_projects: Some(3),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/users");

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "SYNTHETIC-IDEMPOTENCY-KEY"})
    );
    assert_eq!(
        serde_json::from_value::<CreateUserHeaders>(headers).unwrap(),
        request.headers
    );
    // The header is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(CreateUserHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<CreateUserHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<CreateUserHeaders>(json!({"Idempotency-Key": null})).is_err());
    assert!(serde_json::from_value::<CreateUserHeaders>(json!({"Idempotency-Key": 42})).is_err());

    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "username": "SYNTHETIC-USER",
            "display_name": "Synthetic User",
            "email": "synthetic-user@example.test",
            "password": "SYNTHETIC-PASSWORD-NOT-A-REAL-SECRET-0123456789",
            "is_admin": false,
            "max_projects": 3
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUserCreate>(encoded.clone()).unwrap(),
        request.body
    );
    // username, display_name and password are required.
    for field in ["username", "display_name", "password"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminUserCreate>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("username", json!(42)),
        ("display_name", json!(false)),
        ("email", json!(42)),
        ("password", json!(42)),
        ("is_admin", json!("true")),
        ("max_projects", json!("three")),
        ("max_projects", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AdminUserCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    // email and is_admin are non-nullable optionals; max_projects is nullable.
    for field in ["email", "is_admin"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<AdminUserCreate>(value).is_err(),
            "null {field}"
        );
    }
    let mut nullable = encoded.clone();
    nullable["max_projects"] = json!(null);
    assert!(serde_json::from_value::<AdminUserCreate>(nullable).is_ok());
    assert!(serde_json::from_value::<AdminUserCreate>(json!(null)).is_err());
}

#[test]
fn create_user_success_matches_contract() {
    // The 201 response also declares Location and ETag headers.
    let fixture = AdminUser {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: "local".into(),
        username: "SYNTHETIC-USER".into(),
        display_name: "Synthetic User".into(),
        email: Some("synthetic-user@example.test".into()),
        is_admin: false,
        time_zone: Some("Asia/Bangkok".into()),
        disabled: Some(false),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_sign_in_at: None,
        projects_created: Some(0),
        max_projects: Some(3),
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
            "email": "synthetic-user@example.test",
            "is_admin": false,
            "time_zone": "Asia/Bangkok",
            "disabled": false,
            "created_at": "2026-12-19T08:22:00Z",
            "projects_created": 0,
            "max_projects": 3,
            "over_limit": false
        })
    );
    assert_eq!(
        serde_json::from_value::<AdminUser>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::CREATED.as_u16(), 201);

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
        ("kind", json!(false)),
        ("username", json!(42)),
        ("display_name", json!(false)),
        ("email", json!(42)),
        ("is_admin", json!("true")),
        ("time_zone", json!(42)),
        ("disabled", json!("false")),
        ("created_at", json!(42)),
        ("last_sign_in_at", json!(42)),
        ("projects_created", json!("zero")),
        ("max_projects", json!("three")),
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
            "is_admin": false,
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

    // The response carries account data only: the typed mirror has no
    // password field (write-only), the fixture emits exactly the declared
    // properties, and no serialized value contains credential material.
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
fn create_user_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks the admin role.
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 409: duplicate username. The Conflict response also allows
    // ALREADY_EXISTS; the contract's idempotency wording uses CONFLICT.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("A user with this username is already registered.".into());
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "CONFLICT", "detail": "A user with this username is already registered."}),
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
