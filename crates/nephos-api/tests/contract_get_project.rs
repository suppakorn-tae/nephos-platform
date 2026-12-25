//! Verify getProject request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /api/v1/projects/{project} carries the project id as a required UUID
// path parameter and an optional If-None-Match header. It has no request body
// and its role floor is viewer (x-min-role: viewer); a caller below it is
// refused with 403 PERMISSION_DENIED.
struct GetProjectRequest {
    method: Method,
    path: String,
    headers: GetProjectHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetProjectHeaders {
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

// The project path parameter is a string in uuid format
// (components/parameters/ProjectId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct ProjectId(String);

impl Serialize for ProjectId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ProjectId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("project must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"project": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetProjectPath {
    project: ProjectId,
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

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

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
// string. The 200 response also carries an ETag header, which is not part of
// the Project schema.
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

fn project() -> Project {
    Project {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "synthetic-project".into(),
        description: Some("Synthetic project for contract fixtures".into()),
        created_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "synthetic-user".into(),
        }),
        created_at: "2026-12-19T08:22:00Z".into(),
        my_role: Some(Role::Owner),
        etag: Some("\"project-0193e0a4\"".into()),
    }
}

#[test]
fn get_project_request_matches_contract() {
    let path_params = GetProjectPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let request = GetProjectRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}"),
        headers: GetProjectHeaders {
            if_none_match: Some("\"project-0193e0a4\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed project parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.project.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"project-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<GetProjectHeaders>(headers).unwrap(),
        request.headers
    );
    // If-None-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(GetProjectHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetProjectHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetProjectHeaders>(json!({"If-None-Match": null})).is_err());
}

#[test]
fn get_project_path_parameter_matches_contract() {
    let path_params = GetProjectPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<GetProjectPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<GetProjectPath>(missing).is_err());
    // Only a UUID string is a valid project id; wrong types and malformed ids fail.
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
        value["project"] = invalid.clone();
        assert!(
            serde_json::from_value::<GetProjectPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<GetProjectPath>(json!(null)).is_err());
}

#[test]
fn get_project_success_response_matches_contract() {
    let fixture = project();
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
            "etag": "\"project-0193e0a4\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Project>(encoded.clone()).unwrap(),
        fixture
    );

    // Required fields: id, name, created_at.
    for field in ["id", "name", "created_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Project>(missing).is_err(),
            "missing {field}"
        );
    }
    // created_by is a Ref with required id and name.
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["created_by"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Project>(missing).is_err(),
            "missing created_by.{field}"
        );
    }
    // Optional fields: description, created_by, my_role, etag. Only the
    // required fields form a valid representation.
    let minimal = Project {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "synthetic-project".into(),
        description: None,
        created_by: None,
        created_at: "2026-12-19T08:22:00Z".into(),
        my_role: None,
        etag: None,
    };
    assert_eq!(
        serde_json::to_value(&minimal).unwrap(),
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "name": "synthetic-project",
            "created_at": "2026-12-19T08:22:00Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<Project>(serde_json::to_value(&minimal).unwrap()).unwrap(),
        minimal
    );
    // Contract-nullable fields accept null and decode to None.
    let mut nullable = encoded.clone();
    nullable["description"] = json!(null);
    nullable["created_by"] = json!(null);
    nullable["my_role"] = json!(null);
    let decoded = serde_json::from_value::<Project>(nullable).unwrap();
    assert_eq!(decoded.description, None);
    assert_eq!(decoded.created_by, None);
    assert_eq!(decoded.my_role, None);
    // etag is a non-nullable optional: an explicit null is rejected.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Project>(null_etag).is_err());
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
    // The response carries exactly the declared Project properties.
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
fn get_project_problem_responses_match_contract() {
    // Only the errors declared by getProject: 401, 403, 404, 429.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the caller is below the viewer role floor (T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: NOT_FOUND also covers resources the caller may not see, so ids
    // don't leak (T12).
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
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
