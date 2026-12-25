//! Verify listNotifications request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// GET /api/v1/notifications has no path parameters, no request body and no
// declared request headers. The operation carries the self role floor
// (x-min-role: self) and is read-only (x-write: false). The declared query
// parameters (page_size, page_token, order_by, unread and after_id) carry no
// required marker, so the typed mirror keeps all five optional.
struct ListNotificationsRequest {
    method: Method,
    path: &'static str,
    query: ListNotificationsQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds, order_by
// defaults to "created_at desc" and unread defaults to false; the fixture
// values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListNotificationsQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    unread: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    after_id: Option<i64>,
}

// order_by must match the declared pattern ^[a-z_]+( (asc|desc))?$: a
// lowercase field name with an optional direction suffix.
fn is_order_by(value: &str) -> bool {
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value, None),
    };
    let field_ok = !field.is_empty() && field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_');
    let direction_ok = match direction {
        None => true,
        Some("asc") | Some("desc") => true,
        Some(_) => false,
    };
    field_ok && direction_ok
}

// Notification: id (the outbox id), title, body, created_at and read are
// required. project_id and incident_id are nullable UUID strings and link is
// a nullable string, all three optional; an explicit null is valid but a
// wrong type is not. The schema carries no credential material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Notification {
    id: i64,
    title: String,
    body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    incident_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    link: Option<String>,
    created_at: String,
    read: bool,
}

// NotificationList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NotificationList {
    items: Vec<Notification>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn notification_fixture() -> Notification {
    Notification {
        id: 4711,
        title: "Synthetic quota warning".into(),
        body: "Synthetic project approached its quota limit.".into(),
        project_id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        incident_id: None,
        link: Some("/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        created_at: "2026-12-19T08:22:00Z".into(),
        read: false,
    }
}

fn list_fixture() -> NotificationList {
    NotificationList {
        items: vec![
            notification_fixture(),
            // A second notification exercising the optional-field-absent case.
            Notification {
                id: 4712,
                title: "Synthetic cluster notice".into(),
                body: "Synthetic cluster-wide maintenance window.".into(),
                project_id: None,
                incident_id: None,
                link: None,
                created_at: "2026-12-21T10:00:00Z".into(),
                read: true,
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn list_notifications_request_matches_contract() {
    let request = ListNotificationsRequest {
        method: Method::GET,
        path: "/api/v1/notifications",
        query: ListNotificationsQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
            unread: Some(true),
            after_id: Some(4711),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/notifications");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc", "unread": true, "after_id": 4711})
    );
    assert_eq!(
        serde_json::from_value::<ListNotificationsQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListNotificationsQuery>(json!({})).unwrap(),
        ListNotificationsQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListNotificationsQuery>(json!({"unread": false})).unwrap(),
        ListNotificationsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            unread: Some(false),
            after_id: None,
        }
    );
    assert_eq!(
        serde_json::from_value::<ListNotificationsQuery>(json!({"after_id": 0})).unwrap(),
        ListNotificationsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            unread: None,
            after_id: Some(0),
        }
    );
    // Fixture values stay inside the declared bounds: page_size 1..=500 and
    // order_by matching the declared pattern.
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    assert!(is_order_by(request.query.order_by.as_ref().unwrap()));
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
        ("unread", json!(42)),
        ("unread", json!("true")),
        ("after_id", json!("4711")),
        ("after_id", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListNotificationsQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_notifications_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": 4711,
                "title": "Synthetic quota warning",
                "body": "Synthetic project approached its quota limit.",
                "project_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "link": "/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "created_at": "2026-12-19T08:22:00Z",
                "read": false
            },
            {
                "id": 4712,
                "title": "Synthetic cluster notice",
                "body": "Synthetic cluster-wide maintenance window.",
                "created_at": "2026-12-21T10:00:00Z",
                "read": true
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<NotificationList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NotificationList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "title", "body", "created_at", "read"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<NotificationList>(value).is_err(),
            "missing notification.{field}"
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
            serde_json::from_value::<NotificationList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("4711")),
        ("id", json!(1.5)),
        ("title", json!(42)),
        ("body", json!(false)),
        ("project_id", json!(42)),
        ("incident_id", json!(42)),
        ("link", json!(42)),
        ("created_at", json!(42)),
        ("read", json!("false")),
        ("read", json!(1)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<NotificationList>(value).is_err(),
            "invalid notification.{field}"
        );
    }
    // project_id, incident_id and link are nullable; the item also
    // deserializes with an explicit null for each of them.
    let mut nullable = encoded.clone();
    nullable["items"][0]["project_id"] = json!(null);
    nullable["items"][0]["incident_id"] = json!(null);
    nullable["items"][0]["link"] = json!(null);
    assert!(serde_json::from_value::<NotificationList>(nullable).is_ok());

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<NotificationList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(
        serde_json::from_value::<NotificationList>(json!({"items": [], "total_size": 0})).is_ok()
    );
    assert!(serde_json::from_value::<NotificationList>(json!({"total_size": 0})).is_err());

    // The list carries notification data only: the fully populated item
    // exposes exactly the declared properties and no serialized value
    // contains credential material.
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
            "body",
            "created_at",
            "id",
            "link",
            "project_id",
            "read",
            "title"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }

    // Declared response statuses: 200, 400, 401, 403, 404 and 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
}

#[test]
fn list_notifications_problem_responses_match_contract() {
    // listNotifications declares 400, 401, 403, 404, 429 and a default
    // ServerError; the fixtures below cover the three declared problem
    // bodies named by the task: 401, 403 and 429.
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller is below the self role floor
    // (x-min-role: self, T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 429: RATE_LIMITED with a retry hint (Retry-After header).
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
