//! Verify searchAccounts request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// GET /accounts has no path parameters, no request body and no declared
// request headers. The operation is available to any signed-in user
// (x-min-role: self) and is read-only (x-write: false). The declared query
// parameters (page_size, page_token, order_by and q) carry no required
// marker, so the typed mirror keeps all four optional.
struct SearchAccountsRequest {
    method: Method,
    path: &'static str,
    query: SearchAccountsQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds, order_by
// defaults to "created_at desc" and q is capped at 128 characters; the
// fixture values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct SearchAccountsQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    q: Option<String>,
}

// The account kind accepts only the values declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// Mirrors the declared order_by pattern ^[a-z_]+( (asc|desc))?$.
fn order_by_matches_pattern(value: &str) -> bool {
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value, None),
    };
    let field_ok = !field.is_empty() && field.chars().all(|c| c.is_ascii_lowercase() || c == '_');
    let direction_ok = matches!(direction, None | Some("asc") | Some("desc"));
    field_ok && direction_ok
}

// AccountSummary carries the fields any signed-in user may see about
// another account (member picker O11). id, kind, username and
// display_name are all required and non-nullable; the schema carries no
// credential material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AccountSummary {
    id: String,
    kind: AccountKind,
    username: String,
    display_name: String,
}

// AccountSummaryList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AccountSummaryList {
    items: Vec<AccountSummary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn account_summary_fixture() -> AccountSummary {
    AccountSummary {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: AccountKind::Local,
        username: "SYNTHETIC-ACCOUNT".into(),
        display_name: "Synthetic Account".into(),
    }
}

fn search_accounts_fixture() -> AccountSummaryList {
    AccountSummaryList {
        items: vec![
            account_summary_fixture(),
            // A second account exercising the sso kind.
            AccountSummary {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                kind: AccountKind::Sso,
                username: "SYNTHETIC-SSO-ACCOUNT".into(),
                display_name: "Synthetic SSO Account".into(),
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn search_accounts_request_matches_contract() {
    let request = SearchAccountsRequest {
        method: Method::GET,
        path: "/api/v1/accounts",
        query: SearchAccountsQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
            q: Some("synthetic".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/accounts");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc", "q": "synthetic"})
    );
    assert_eq!(
        serde_json::from_value::<SearchAccountsQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<SearchAccountsQuery>(json!({})).unwrap(),
        SearchAccountsQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<SearchAccountsQuery>(json!({"q": "synthetic"})).unwrap(),
        SearchAccountsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            q: Some("synthetic".into()),
        }
    );
    // Fixture values stay inside the declared bounds: page_size 1..=500,
    // q at most 128 characters and order_by matching its declared pattern.
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    assert!(request.query.q.as_ref().unwrap().len() <= 128);
    assert!(order_by_matches_pattern(
        request.query.order_by.as_ref().unwrap()
    ));
    assert!(order_by_matches_pattern("name"));
    assert!(order_by_matches_pattern("username asc"));
    assert!(!order_by_matches_pattern("Name"));
    assert!(!order_by_matches_pattern("name sideways"));
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
        ("q", json!([])),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<SearchAccountsQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn search_accounts_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = search_accounts_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "kind": "local",
                "username": "SYNTHETIC-ACCOUNT",
                "display_name": "Synthetic Account"
            },
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                "kind": "sso",
                "username": "SYNTHETIC-SSO-ACCOUNT",
                "display_name": "Synthetic SSO Account"
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<AccountSummaryList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AccountSummaryList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "kind", "username", "display_name"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AccountSummaryList>(value).is_err(),
            "missing account.{field}"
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
            serde_json::from_value::<AccountSummaryList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("kind", json!("root")),
        ("username", json!(42)),
        ("display_name", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<AccountSummaryList>(value).is_err(),
            "invalid account.{field}"
        );
    }
    // All four AccountSummary properties are required and non-nullable:
    // an explicit null is rejected for each of them.
    for field in ["id", "kind", "username", "display_name"] {
        let mut value = encoded.clone();
        value["items"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<AccountSummaryList>(value).is_err(),
            "null account.{field}"
        );
    }

    // Empty result: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<AccountSummaryList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(
        serde_json::from_value::<AccountSummaryList>(json!({"items": [], "total_size": 0})).is_ok()
    );
    assert!(serde_json::from_value::<AccountSummaryList>(json!({"total_size": 0})).is_err());

    // The list carries account summaries only: each item exposes exactly
    // the declared properties and no serialized value contains credential
    // material.
    let mut keys: Vec<&str> = encoded["items"][0]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(keys, ["display_name", "id", "kind", "username"]);
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn search_accounts_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks a required role. The
    // declared response also allows CSRF_MISMATCH for state-changing calls;
    // this operation is read-only (x-write: false), so the fixture uses
    // PERMISSION_DENIED.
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
