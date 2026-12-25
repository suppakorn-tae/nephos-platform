//! Verify listAllProjects request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/admin/projects has no path parameters, no request body and no
// declared request headers. The operation requires the admin role
// (x-min-role: admin) and is read-only (x-write: false). The declared query
// parameters (page_size, page_token, order_by and q) carry no required
// marker, so the typed mirror keeps all four optional.
struct ListAllProjectsRequest {
    method: Method,
    path: &'static str,
    query: ListAllProjectsQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds, order_by
// defaults to "created_at desc" and q is capped at 128 characters; the
// fixture values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListAllProjectsQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    q: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// Project roles accepted by the contract (D-77).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
}

// Ref identifies another resource by id and display name.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// The admin caps object carries the four quota limits as nullable integers;
// a null limit means unlimited.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectCaps {
    #[serde(skip_serializing_if = "Option::is_none")]
    millivcpu: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ram_mib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_gib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    public_ip: Option<i64>,
}

// AdminProject composes Project with caps and uses_defaults. id, name and
// created_at are required. description, created_by and my_role are nullable;
// etag, caps and uses_defaults are optional non-nullable properties. The
// schema carries no credential material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminProject {
    id: String,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    my_role: Option<Role>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    caps: Option<ProjectCaps>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    uses_defaults: Option<bool>,
}

// AdminProjectList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminProjectList {
    items: Vec<AdminProject>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn admin_project_fixture() -> AdminProject {
    AdminProject {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "example-project".into(),
        description: Some("Synthetic admin project".into()),
        created_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "example-user".into(),
        }),
        created_at: "2026-12-19T08:22:00Z".into(),
        my_role: Some(Role::Owner),
        etag: Some("\"project-1\"".into()),
        caps: Some(ProjectCaps {
            millivcpu: Some(2000),
            ram_mib: Some(4096),
            disk_gib: Some(40),
            public_ip: Some(1),
        }),
        uses_defaults: Some(false),
    }
}

fn list_fixture() -> AdminProjectList {
    AdminProjectList {
        items: vec![
            admin_project_fixture(),
            // A second project exercising the optional-field-absent case and
            // quota defaults in place of explicit caps.
            AdminProject {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
                name: "defaults-project".into(),
                description: None,
                created_by: None,
                created_at: "2026-12-21T10:00:00Z".into(),
                my_role: None,
                etag: None,
                caps: None,
                uses_defaults: Some(true),
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 2,
    }
}

#[test]
fn list_all_projects_request_matches_contract() {
    let request = ListAllProjectsRequest {
        method: Method::GET,
        path: "/api/v1/admin/projects",
        query: ListAllProjectsQuery {
            page_size: Some(25),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
            q: Some("synthetic".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/projects");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 25, "page_token": "next-page", "order_by": "name asc", "q": "synthetic"})
    );
    assert_eq!(
        serde_json::from_value::<ListAllProjectsQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListAllProjectsQuery>(json!({})).unwrap(),
        ListAllProjectsQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListAllProjectsQuery>(json!({"q": "synthetic"})).unwrap(),
        ListAllProjectsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            q: Some("synthetic".into()),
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
        ("q", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListAllProjectsQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_all_projects_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "name": "example-project",
                "description": "Synthetic admin project",
                "created_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "example-user"},
                "created_at": "2026-12-19T08:22:00Z",
                "my_role": "owner",
                "etag": "\"project-1\"",
                "caps": {"millivcpu": 2000, "ram_mib": 4096, "disk_gib": 40, "public_ip": 1},
                "uses_defaults": false
            },
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "name": "defaults-project",
                "created_at": "2026-12-21T10:00:00Z",
                "uses_defaults": true
            }
        ], "next_page_token": "next-page", "total_size": 2})
    );
    assert_eq!(
        serde_json::from_value::<AdminProjectList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "created_at"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "missing project.{field}"
        );
    }
    for field in ["id", "name"] {
        let mut value = encoded.clone();
        value["items"][0]["created_by"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "missing created_by.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("2")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("description", json!(42)),
        ("created_by", json!(42)),
        ("created_at", json!(42)),
        ("my_role", json!(42)),
        ("my_role", json!("admin")),
        ("etag", json!(42)),
        ("caps", json!(42)),
        ("uses_defaults", json!("true")),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "invalid project.{field}"
        );
    }
    for (field, invalid) in [("id", json!(42)), ("name", json!(false))] {
        let mut value = encoded.clone();
        value["items"][0]["created_by"][field] = invalid;
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "invalid created_by.{field}"
        );
    }
    for (field, invalid) in [
        ("millivcpu", json!("2000")),
        ("ram_mib", json!(true)),
        ("disk_gib", json!([])),
        ("public_ip", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0]["caps"][field] = invalid;
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "invalid caps.{field}"
        );
    }
    // description, created_by and my_role are nullable; the item also
    // deserializes with an explicit null for each of them. The caps limits
    // are nullable integers as well.
    let mut nullable = encoded.clone();
    nullable["items"][0]["description"] = json!(null);
    nullable["items"][0]["created_by"] = json!(null);
    nullable["items"][0]["my_role"] = json!(null);
    nullable["items"][0]["caps"]["millivcpu"] = json!(null);
    nullable["items"][0]["caps"]["ram_mib"] = json!(null);
    nullable["items"][0]["caps"]["disk_gib"] = json!(null);
    nullable["items"][0]["caps"]["public_ip"] = json!(null);
    assert!(serde_json::from_value::<AdminProjectList>(nullable).is_ok());
    // etag, caps and uses_defaults are non-nullable optionals.
    for field in ["etag", "caps", "uses_defaults"] {
        let mut value = encoded.clone();
        value["items"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<AdminProjectList>(value).is_err(),
            "null project.{field}"
        );
    }

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<AdminProjectList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(
        serde_json::from_value::<AdminProjectList>(json!({"items": [], "total_size": 0})).is_ok()
    );
    assert!(serde_json::from_value::<AdminProjectList>(json!({"total_size": 0})).is_err());

    // The list carries project data only: each item exposes exactly the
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
            "caps",
            "created_at",
            "created_by",
            "description",
            "etag",
            "id",
            "my_role",
            "name",
            "uses_defaults"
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
fn list_all_projects_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks the admin role; the
    // contract also allows CSRF_MISMATCH, which does not apply to this
    // read-only operation.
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
