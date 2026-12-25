//! Verify createProject request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// POST /projects has no path parameters. The operation requires the self role
// (x-min-role: self, any authenticated caller) and declares the Idempotency-Key
// header without a required marker, so the typed mirror keeps it optional.
struct CreateProjectRequest {
    method: Method,
    path: &'static str,
    headers: CreateProjectHeaders,
    body: ProjectCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateProjectHeaders {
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

// name is required and must match the contract pattern
// ^[a-z][a-z0-9-]{0,62}$; description is an optional non-nullable string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectCreate {
    name: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<String>,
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

// Project: id, name and created_at are required. description, created_by and
// my_role are nullable optionals; etag is a readOnly optional non-nullable
// string.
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
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn create_project_request_matches_contract() {
    let request = CreateProjectRequest {
        method: Method::POST,
        path: "/api/v1/projects",
        headers: CreateProjectHeaders {
            idempotency_key: Some("SYNTHETIC-IDEMPOTENCY-KEY".into()),
        },
        body: ProjectCreate {
            name: "synthetic-project".into(),
            description: Some("Synthetic project for contract fixtures".into()),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/projects");

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "SYNTHETIC-IDEMPOTENCY-KEY"})
    );
    assert_eq!(
        serde_json::from_value::<CreateProjectHeaders>(headers).unwrap(),
        request.headers
    );
    // The header is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(CreateProjectHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<CreateProjectHeaders>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<CreateProjectHeaders>(json!({"Idempotency-Key": null})).is_err()
    );
    assert!(
        serde_json::from_value::<CreateProjectHeaders>(json!({"Idempotency-Key": 42})).is_err()
    );

    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "name": "synthetic-project",
            "description": "Synthetic project for contract fixtures"
        })
    );
    assert_eq!(
        serde_json::from_value::<ProjectCreate>(encoded.clone()).unwrap(),
        request.body
    );
    // name is required; description is optional and may be omitted.
    let mut missing_name = encoded.clone();
    missing_name.as_object_mut().unwrap().remove("name");
    assert!(serde_json::from_value::<ProjectCreate>(missing_name).is_err());
    let mut without_description = encoded.clone();
    without_description
        .as_object_mut()
        .unwrap()
        .remove("description");
    assert!(serde_json::from_value::<ProjectCreate>(without_description).is_ok());
    for (field, invalid) in [
        ("name", json!(42)),
        ("name", json!(false)),
        ("description", json!(42)),
        ("description", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ProjectCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    // description is a non-nullable optional: an explicit null is rejected.
    let mut null_description = encoded;
    null_description["description"] = json!(null);
    assert!(serde_json::from_value::<ProjectCreate>(null_description).is_err());
    assert!(serde_json::from_value::<ProjectCreate>(json!(null)).is_err());
}

#[test]
fn create_project_success_matches_contract() {
    // The 201 response also declares Location and ETag headers.
    let fixture = Project {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "synthetic-project".into(),
        description: Some("Synthetic project for contract fixtures".into()),
        created_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "synthetic-user".into(),
        }),
        created_at: "2026-12-19T08:22:00Z".into(),
        // The caller becomes owner.
        my_role: Some(Role::Owner),
        etag: Some("\"project-1\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "synthetic-project",
            "description": "Synthetic project for contract fixtures",
            "created_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "synthetic-user"},
            "created_at": "2026-12-19T08:22:00Z",
            "my_role": "owner",
            "etag": "\"project-1\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Project>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::CREATED.as_u16(), 201);

    for field in ["id", "name", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Project>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["created_by"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Project>(missing).is_err(),
            "missing created_by.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("description", json!(42)),
        ("created_by", json!(42)),
        ("created_at", json!(42)),
        ("my_role", json!("admin")),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Project>(value).is_err(),
            "invalid {field}"
        );
    }
    // description, created_by and my_role are nullable; the fixture also
    // deserializes with an explicit null for each of them.
    assert!(
        serde_json::from_value::<Project>(json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "synthetic-project",
            "created_at": "2026-12-19T08:22:00Z",
            "description": null,
            "created_by": null,
            "my_role": null
        }))
        .is_ok()
    );
    // etag is a non-nullable optional: an explicit null is rejected.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Project>(null_etag).is_err());

    // The response carries project data only: the fixture emits exactly the
    // declared properties and no serialized value contains secret material.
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
            "created_by",
            "description",
            "etag",
            "id",
            "my_role",
            "name"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["secret", "password", "token"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn create_project_problem_responses_match_contract() {
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the operation requires only the self role, so its declared 403 is
    // PROJECT_CREATION_DISABLED when only admins may create (H-37).
    let mut creation_disabled = Problem::new(
        "https://nephos.dev/problems/forbidden",
        "Forbidden",
        StatusCode::FORBIDDEN,
        ErrorCode::ProjectCreationDisabled,
    );
    creation_disabled.detail =
        Some("Project creation is disabled; only admins may create projects.".into());
    // 409: project names are unique per creator, so a duplicate name is
    // ALREADY_EXISTS; the Conflict response also allows CONFLICT.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::AlreadyExists,
    );
    conflict.detail = Some("A project with this name already exists.".into());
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
            creation_disabled,
            json!({"type": "https://nephos.dev/problems/forbidden", "title": "Forbidden", "status": 403, "code": "PROJECT_CREATION_DISABLED", "detail": "Project creation is disabled; only admins may create projects."}),
        ),
        (
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "ALREADY_EXISTS", "detail": "A project with this name already exists."}),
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
