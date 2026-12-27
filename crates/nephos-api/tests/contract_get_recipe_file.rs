//! Verify getRecipeFile request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// The admin read takes a recipe UUID and an optional If-None-Match header.
struct GetRecipeFileRequest {
    method: Method,
    path: String,
    headers: GetRecipeFileHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetRecipeFileHeaders {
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
        let lengths = [8, 4, 4, 4, 12];
        if groups.len() != lengths.len()
            || !groups.iter().zip(lengths).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("recipe must be a UUID string"));
        }
        Ok(Self(value))
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetRecipeFilePath {
    recipe: RecipeId,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RecipeFile {
    file: String,
}

struct RecipeFileResponse {
    status: StatusCode,
    content_type: &'static str,
    etag: Option<String>,
    body: RecipeFile,
}

const RECIPE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn request_matches_contract() {
    let request = GetRecipeFileRequest {
        method: Method::GET,
        path: format!("/api/v1/admin/recipes/{RECIPE_EXAMPLE}/file"),
        headers: GetRecipeFileHeaders {
            if_none_match: Some("\"recipe-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/admin/recipes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/file"
    );
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"recipe-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetRecipeFileHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetRecipeFileHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(
        serde_json::from_value::<GetRecipeFileHeaders>(json!({}))
            .unwrap()
            .if_none_match
            .is_none()
    );
    for invalid in [json!(42), json!(null), json!(false)] {
        assert!(
            serde_json::from_value::<GetRecipeFileHeaders>(json!({"If-None-Match": invalid}))
                .is_err()
        );
    }
}

#[test]
fn path_parameter_matches_contract() {
    let path = GetRecipeFilePath {
        recipe: RecipeId(RECIPE_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"recipe": RECIPE_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<GetRecipeFilePath>(encoded).unwrap(),
        path
    );
    assert!(serde_json::from_value::<GetRecipeFilePath>(json!({})).is_err());
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        assert!(serde_json::from_value::<GetRecipeFilePath>(json!({"recipe": invalid})).is_err());
    }
    assert!(serde_json::from_value::<GetRecipeFilePath>(json!(null)).is_err());
}

#[test]
fn success_response_matches_contract() {
    let response = RecipeFileResponse {
        status: StatusCode::OK,
        content_type: "application/json",
        etag: Some("\"recipe-v1\"".into()),
        body: RecipeFile {
            file: "name: example\nversion: 1\n".into(),
        },
    };
    assert_eq!(response.status.as_u16(), 200);
    assert_eq!(response.content_type, "application/json");
    assert_eq!(response.etag.as_deref(), Some("\"recipe-v1\""));
    let encoded = serde_json::to_value(&response.body).unwrap();
    assert_eq!(encoded, json!({"file": "name: example\nversion: 1\n"}));
    assert_eq!(
        serde_json::from_value::<RecipeFile>(encoded).unwrap(),
        response.body
    );
    for invalid in [
        json!({}),
        json!({"file": null}),
        json!({"file": 42}),
        json!(null),
    ] {
        assert!(serde_json::from_value::<RecipeFile>(invalid).is_err());
    }
}

#[test]
fn not_modified_response_matches_contract() {
    let status = StatusCode::NOT_MODIFIED;
    let body: Option<()> = None;
    assert_eq!(status.as_u16(), 304);
    assert!(body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    for (status, code, name, title, encoded_code) in [
        (
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{name}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": encoded_code})
        );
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
