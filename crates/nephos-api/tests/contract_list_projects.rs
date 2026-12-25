//! Verify listProjects request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Serialize};
use serde_json::json;

// GET /projects has no path-level parameters or request body.
struct ListProjectsRequest {
    method: Method,
    path: &'static str,
    query: ProjectQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ProjectQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    q: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    all: Option<bool>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Project {
    id: String,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    my_role: Option<Role>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectList {
    items: Vec<Project>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

#[test]
fn list_projects_request_matches_contract() {
    let request = ListProjectsRequest {
        method: Method::GET,
        path: "/api/v1/projects",
        query: ProjectQuery {
            page_size: Some(25),
            page_token: Some("next-page".into()),
            order_by: Some("name asc".into()),
            q: Some("example".into()),
            all: Some(false),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/projects");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 25, "page_token": "next-page", "order_by": "name asc", "q": "example", "all": false})
    );
    assert_eq!(
        serde_json::from_value::<ProjectQuery>(encoded.clone()).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::from_value::<ProjectQuery>(json!({})).unwrap(),
        ProjectQuery::default()
    );
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_token", json!(1)),
        ("order_by", json!(false)),
        ("q", json!([])),
        ("all", json!("false")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ProjectQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_projects_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = ProjectList {
        items: vec![Project {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            name: "example-project".into(),
            description: Some("Synthetic project".into()),
            created_by: Some(Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                name: "example-user".into(),
            }),
            created_at: "2026-12-19T08:22:00Z".into(),
            my_role: Some(Role::Owner),
            etag: Some("\"project-1\"".into()),
        }],
        next_page_token: Some("next-page".into()),
        total_size: 2,
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "example-project", "description": "Synthetic project", "created_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "example-user"}, "created_at": "2026-12-19T08:22:00Z", "my_role": "owner", "etag": "\"project-1\""}], "next_page_token": "next-page", "total_size": 2})
    );
    assert_eq!(
        serde_json::from_value::<ProjectList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "created_at"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectList>(value).is_err(),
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
            serde_json::from_value::<ProjectList>(value).is_err(),
            "missing created_by.{field}"
        );
    }
    for (field, invalid) in [("my_role", json!("admin")), ("created_at", json!(42))] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectList>(value).is_err(),
            "invalid {field}"
        );
    }
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<ProjectList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    let mut nullable = encoded;
    nullable["items"][0]["created_by"] = json!(null);
    nullable["items"][0]["my_role"] = json!(null);
    nullable["items"][0]["description"] = json!(null);
    assert!(serde_json::from_value::<ProjectList>(nullable).is_ok());
}

#[test]
fn list_projects_problem_responses_match_contract() {
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let mut limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    limited.retry_after_s = Some(30);
    for (problem, expected) in [
        (
            unauthorized,
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
        ),
    ] {
        let encoded = serde_json::to_value(&problem).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            problem
        );
        for field in ["type", "title", "status", "code"] {
            let mut value = encoded.clone();
            value.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "missing {field}"
            );
        }
        let mut invalid = encoded;
        invalid["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid).is_err());
    }
}
