//! Verify setRecipeFile request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const RECIPE_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[derive(Debug, PartialEq)]
struct RecipeId(String);

impl Serialize for RecipeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for RecipeId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        let groups: Vec<&str> = value.split('-').collect();
        if groups.len() != 5
            || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("recipe must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RecipePath {
    recipe: RecipeId,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RequestHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RecipeFile {
    file: String,
}

struct SetRecipeFileRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: RecipeFile,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Recipe {
    id: RecipeId,
    name: String,
    title: String,
    versions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    offered_versions: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    works_on: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    suggest_pci_vendor: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    updated_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = SetRecipeFileRequest {
        method: Method::PUT,
        path: format!("/api/v1/admin/recipes/{RECIPE_ID}/file"),
        content_type: "application/json",
        headers: RequestHeaders {
            if_match: Some("\"recipe-v1\"".into()),
        },
        body: RecipeFile {
            file: "versions:\n  - 1.0.0\n".into(),
        },
    };
    assert_eq!(request.method, Method::PUT);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/recipes/{RECIPE_ID}/file")
    );
    assert_eq!(request.content_type, "application/json");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"recipe-v1\""}));
    assert_eq!(
        serde_json::from_value::<RequestHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(RequestHeaders { if_match: None }).unwrap(),
        json!({})
    );
    for invalid in [json!(null), json!(42)] {
        assert!(serde_json::from_value::<RequestHeaders>(json!({"If-Match": invalid})).is_err());
    }
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(body, json!({"file": "versions:\n  - 1.0.0\n"}));
    assert_eq!(
        serde_json::from_value::<RecipeFile>(body).unwrap(),
        request.body
    );
}

#[test]
fn path_parameter_matches_contract() {
    let path = RecipePath {
        recipe: RecipeId(RECIPE_ID.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"recipe": RECIPE_ID}));
    assert_eq!(serde_json::from_value::<RecipePath>(encoded).unwrap(), path);
    for invalid in [
        json!({}),
        json!(null),
        json!({"recipe": null}),
        json!({"recipe": 42}),
        json!({"recipe": "not-a-uuid"}),
        json!({"recipe": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0g"}),
    ] {
        assert!(serde_json::from_value::<RecipePath>(invalid).is_err());
    }
}

#[test]
fn request_body_rejects_invalid_schema_values() {
    for invalid in [
        json!(null),
        json!({}),
        json!({"file": null}),
        json!({"file": 42}),
        json!({"file": []}),
    ] {
        assert!(serde_json::from_value::<RecipeFile>(invalid).is_err());
    }
    // Parsing the YAML is a separate semantic validation, not a schema constraint.
    assert!(serde_json::from_value::<RecipeFile>(json!({"file": ""})).is_ok());
}

#[test]
fn success_response_matches_contract() {
    let response = Recipe {
        id: RecipeId(RECIPE_ID.into()),
        name: "docker".into(),
        title: "Docker".into(),
        versions: vec!["1.0.0".into()],
        offered_versions: Some(vec!["1.0.0".into()]),
        works_on: Some(vec!["debian".into()]),
        suggest_pci_vendor: Some("10de".into()),
        updated_at: Some("2026-12-19T08:22:00Z".into()),
        etag: Some("\"recipe-v2\"".into()),
    };
    let status = StatusCode::OK;
    let etag = "\"recipe-v2\"";
    assert_eq!(status.as_u16(), 200);
    assert_eq!(etag, response.etag.as_deref().unwrap());
    let encoded = serde_json::to_value(&response).unwrap();
    assert_eq!(
        encoded,
        json!({"id": RECIPE_ID, "name": "docker", "title": "Docker", "versions": ["1.0.0"], "offered_versions": ["1.0.0"], "works_on": ["debian"], "suggest_pci_vendor": "10de", "updated_at": "2026-12-19T08:22:00Z", "etag": "\"recipe-v2\""})
    );
    assert_eq!(
        serde_json::from_value::<Recipe>(encoded.clone()).unwrap(),
        response
    );
    for field in ["id", "name", "title", "versions"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Recipe>(missing).is_err(),
            "missing {field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    let mut invalid_file = Problem::new(
        "https://nephos.dev/problems/failed-precondition",
        "Unprocessable",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::FailedPrecondition,
    );
    invalid_file.violations = Some(vec![Violation {
        field: Some("file".into()),
        code: ErrorCode::InvalidArgument,
        message: "Recipe file could not be parsed.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    let fixtures = [
        (
            Problem::new(
                "https://nephos.dev/problems/invalid-argument",
                "Invalid Argument",
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidArgument,
            ),
            json!({"type":"https://nephos.dev/problems/invalid-argument", "title":"Invalid Argument", "status":400, "code":"INVALID_ARGUMENT"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated", "title":"Unauthenticated", "status":401, "code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied", "title":"Permission Denied", "status":403, "code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found", "title":"Not Found", "status":404, "code":"NOT_FOUND"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/conflict",
                "Conflict",
                StatusCode::CONFLICT,
                ErrorCode::Conflict,
            ),
            json!({"type":"https://nephos.dev/problems/conflict", "title":"Conflict", "status":409, "code":"CONFLICT"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/precondition-failed",
                "Precondition Failed",
                StatusCode::PRECONDITION_FAILED,
                ErrorCode::PreconditionFailed,
            ),
            json!({"type":"https://nephos.dev/problems/precondition-failed", "title":"Precondition Failed", "status":412, "code":"PRECONDITION_FAILED"}),
        ),
        (
            invalid_file,
            json!({"type":"https://nephos.dev/problems/failed-precondition", "title":"Unprocessable", "status":422, "code":"FAILED_PRECONDITION", "violations":[{"field":"file", "code":"INVALID_ARGUMENT", "message":"Recipe file could not be parsed."}]}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited", "title":"Rate Limited", "status":429, "code":"RATE_LIMITED", "retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unavailable",
                "Unavailable",
                StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::Unavailable,
            ),
            json!({"type":"https://nephos.dev/problems/unavailable", "title":"Unavailable", "status":503, "code":"UNAVAILABLE"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal", "title":"Internal", "status":500, "code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded", "title":"Deadline Exceeded", "status":504, "code":"DEADLINE_EXCEEDED"}),
        ),
    ];
    for (fixture, expected) in fixtures {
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
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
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
