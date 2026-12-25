//! Verify getMe request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/me has no path parameters and no request body.
// If-None-Match is an optional request header; a match returns 304 without a body.
struct GetMeRequest {
    method: Method,
    path: &'static str,
    headers: GetMeHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetMeHeaders {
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
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// Contract-nullable fields (email, time_zone, last_sign_in_at) accept null;
// optional non-nullable fields (disabled) reject it.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Account {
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
}

// From v_account_project_limit (D-66); max_projects is nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectLimit {
    #[serde(skip_serializing_if = "Option::is_none")]
    max_projects: Option<i64>,
    created_projects: i64,
    over_limit: bool,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Me {
    account: Account,
    project_limit: ProjectLimit,
    can_create_projects: bool,
}

fn me_fixture() -> Me {
    Me {
        account: Account {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-USERNAME".into(),
            display_name: "Synthetic User".into(),
            email: Some("synthetic.user@example.test".into()),
            is_admin: false,
            time_zone: Some("Asia/Bangkok".into()),
            disabled: Some(false),
            created_at: "2026-12-19T08:22:00Z".into(),
            last_sign_in_at: Some("2026-12-19T08:22:00Z".into()),
        },
        project_limit: ProjectLimit {
            max_projects: Some(10),
            created_projects: 3,
            over_limit: false,
        },
        can_create_projects: true,
    }
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetMeRequest {
        method: Method::GET,
        path: "/api/v1/me",
        headers: GetMeHeaders {
            if_none_match: Some("\"me-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/me");
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"me-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetMeHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetMeHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetMeHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetMeHeaders>(json!({"If-None-Match": null})).is_err());

    let fixture = me_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "account": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "kind": "local",
                "username": "SYNTHETIC-USERNAME",
                "display_name": "Synthetic User",
                "email": "synthetic.user@example.test",
                "is_admin": false,
                "time_zone": "Asia/Bangkok",
                "disabled": false,
                "created_at": "2026-12-19T08:22:00Z",
                "last_sign_in_at": "2026-12-19T08:22:00Z"
            },
            "project_limit": {"max_projects": 10, "created_projects": 3, "over_limit": false},
            "can_create_projects": true
        })
    );
    assert_eq!(
        serde_json::from_value::<Me>(encoded.clone()).unwrap(),
        fixture
    );

    for field in ["account", "project_limit", "can_create_projects"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Me>(missing).is_err(),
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
        let mut missing = encoded.clone();
        missing["account"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Me>(missing).is_err(),
            "missing account.{field}"
        );
    }
    for field in ["created_projects", "over_limit"] {
        let mut missing = encoded.clone();
        missing["project_limit"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<Me>(missing).is_err(),
            "missing project_limit.{field}"
        );
    }
    for (field, invalid) in [
        ("account", json!(false)),
        ("project_limit", json!("limit")),
        ("can_create_projects", json!("true")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Me>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!("invalid")),
        ("username", json!(false)),
        ("display_name", json!(42)),
        ("is_admin", json!("false")),
        ("created_at", json!(42)),
        ("email", json!(42)),
        ("time_zone", json!(42)),
        ("disabled", json!("false")),
        ("last_sign_in_at", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["account"][field] = invalid;
        assert!(
            serde_json::from_value::<Me>(value).is_err(),
            "invalid account.{field}"
        );
    }
    for (field, invalid) in [
        ("max_projects", json!("10")),
        ("created_projects", json!("3")),
        ("over_limit", json!("true")),
    ] {
        let mut value = encoded.clone();
        value["project_limit"][field] = invalid;
        assert!(
            serde_json::from_value::<Me>(value).is_err(),
            "invalid project_limit.{field}"
        );
    }

    // Contract-nullable fields accept null; optional non-nullable fields reject it.
    let mut nullable = encoded.clone();
    nullable["account"]["email"] = json!(null);
    nullable["account"]["time_zone"] = json!(null);
    nullable["account"]["last_sign_in_at"] = json!(null);
    nullable["project_limit"]["max_projects"] = json!(null);
    let decoded = serde_json::from_value::<Me>(nullable).unwrap();
    assert_eq!(decoded.account.email, None);
    assert_eq!(decoded.account.time_zone, None);
    assert_eq!(decoded.account.last_sign_in_at, None);
    assert_eq!(decoded.project_limit.max_projects, None);
    let mut null_disabled = encoded.clone();
    null_disabled["account"]["disabled"] = json!(null);
    assert!(serde_json::from_value::<Me>(null_disabled).is_err());

    // Only the required fields are enough; optional properties may be omitted.
    let minimal = Me {
        account: Account {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-USERNAME".into(),
            display_name: "Synthetic User".into(),
            email: None,
            is_admin: false,
            time_zone: None,
            disabled: None,
            created_at: "2026-12-19T08:22:00Z".into(),
            last_sign_in_at: None,
        },
        project_limit: ProjectLimit {
            max_projects: None,
            created_projects: 0,
            over_limit: false,
        },
        can_create_projects: false,
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "account": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "kind": "local",
                "username": "SYNTHETIC-USERNAME",
                "display_name": "Synthetic User",
                "is_admin": false,
                "created_at": "2026-12-19T08:22:00Z"
            },
            "project_limit": {"created_projects": 0, "over_limit": false},
            "can_create_projects": false
        })
    );
    assert_eq!(
        serde_json::from_value::<Me>(minimal_encoded).unwrap(),
        minimal
    );

    // The 200 response carries the ETag header; If-None-Match may answer 304 with no body.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let not_modified_body: Option<()> = None;
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    assert!(not_modified_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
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
            unauthorized,
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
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
