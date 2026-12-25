//! Verify listUsers request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/users has no path parameters, no request body and no declared
// request headers. The operation requires the admin role (x-min-role: admin)
// and is read-only (x-write: false). The declared query parameters
// (page_size, page_token, order_by, q and kind) carry no required marker, so
// the typed mirror keeps all five optional.
struct ListUsersRequest {
    method: Method,
    path: &'static str,
    query: ListUsersQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds, order_by
// defaults to "created_at desc" and q is capped at 128 characters; the
// fixture values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListUsersQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    q: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kind: Option<UserKind>,
}

// The kind filter accepts only the values declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum UserKind {
    Local,
    Sso,
    Iam,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// AdminUser composes Account with projects_created, max_projects and
// over_limit. id, kind, username, display_name, is_admin and created_at are
// required. email, time_zone, last_sign_in_at and max_projects are nullable;
// disabled, projects_created and over_limit are optional non-nullable
// properties. The schema carries no credential material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUser {
    id: String,
    kind: UserKind,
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

// AdminUserList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminUserList {
    items: Vec<AdminUser>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn admin_user_fixture() -> AdminUser {
    AdminUser {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: UserKind::Local,
        username: "SYNTHETIC-USER".into(),
        display_name: "Synthetic User".into(),
        email: Some("synthetic-user@example.test".into()),
        is_admin: false,
        time_zone: Some("Asia/Bangkok".into()),
        disabled: Some(false),
        created_at: "2026-12-19T08:22:00Z".into(),
        last_sign_in_at: Some("2026-12-20T09:30:00Z".into()),
        projects_created: Some(0),
        max_projects: Some(3),
        over_limit: Some(false),
    }
}

fn list_fixture() -> AdminUserList {
    AdminUserList {
        items: vec![
            admin_user_fixture(),
            // A second account exercising the optional-field-absent case.
            AdminUser {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                kind: UserKind::Sso,
                username: "SYNTHETIC-SSO-USER".into(),
                display_name: "Synthetic SSO User".into(),
                email: None,
                is_admin: true,
                time_zone: None,
                disabled: None,
                created_at: "2026-12-21T10:00:00Z".into(),
                last_sign_in_at: None,
                projects_created: None,
                max_projects: None,
                over_limit: None,
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn list_users_request_matches_contract() {
    let request = ListUsersRequest {
        method: Method::GET,
        path: "/api/v1/admin/users",
        query: ListUsersQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
            q: Some("synthetic".into()),
            kind: Some(UserKind::Local),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/users");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc", "q": "synthetic", "kind": "local"})
    );
    assert_eq!(
        serde_json::from_value::<ListUsersQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListUsersQuery>(json!({})).unwrap(),
        ListUsersQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListUsersQuery>(json!({"kind": "iam"})).unwrap(),
        ListUsersQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            q: None,
            kind: Some(UserKind::Iam),
        }
    );
    // Fixture values stay inside the declared bounds: page_size 1..=500 and
    // q at most 128 characters.
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    assert!(request.query.q.as_ref().unwrap().len() <= 128);
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
        ("q", json!([])),
        ("kind", json!(42)),
        ("kind", json!("root")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListUsersQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_users_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "kind": "local",
                "username": "SYNTHETIC-USER",
                "display_name": "Synthetic User",
                "email": "synthetic-user@example.test",
                "is_admin": false,
                "time_zone": "Asia/Bangkok",
                "disabled": false,
                "created_at": "2026-12-19T08:22:00Z",
                "last_sign_in_at": "2026-12-20T09:30:00Z",
                "projects_created": 0,
                "max_projects": 3,
                "over_limit": false
            },
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                "kind": "sso",
                "username": "SYNTHETIC-SSO-USER",
                "display_name": "Synthetic SSO User",
                "is_admin": true,
                "created_at": "2026-12-21T10:00:00Z"
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<AdminUserList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminUserList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "kind",
        "username",
        "display_name",
        "is_admin",
        "created_at",
    ] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminUserList>(value).is_err(),
            "missing user.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("3")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AdminUserList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("kind", json!("root")),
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
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<AdminUserList>(value).is_err(),
            "invalid user.{field}"
        );
    }
    // email, time_zone, last_sign_in_at and max_projects are nullable; the
    // item also deserializes with an explicit null for each of them.
    let mut nullable = encoded.clone();
    nullable["items"][0]["email"] = json!(null);
    nullable["items"][0]["time_zone"] = json!(null);
    nullable["items"][0]["last_sign_in_at"] = json!(null);
    nullable["items"][0]["max_projects"] = json!(null);
    assert!(serde_json::from_value::<AdminUserList>(nullable).is_ok());
    // disabled, projects_created and over_limit are non-nullable optionals.
    for field in ["disabled", "projects_created", "over_limit"] {
        let mut value = encoded.clone();
        value["items"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<AdminUserList>(value).is_err(),
            "null user.{field}"
        );
    }

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<AdminUserList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(serde_json::from_value::<AdminUserList>(json!({"items": [], "total_size": 0})).is_ok());
    assert!(serde_json::from_value::<AdminUserList>(json!({"total_size": 0})).is_err());

    // The list carries account data only: each item exposes exactly the
    // declared properties and no serialized value contains credential
    // material.
    let mut keys: Vec<&str> = encoded["items"][0]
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
fn list_users_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks the admin role; the
    // contract also allows CSRF_MISMATCH for state-changing calls.
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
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
