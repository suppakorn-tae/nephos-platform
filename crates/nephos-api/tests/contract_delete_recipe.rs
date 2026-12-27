//! Verify deleteRecipe request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// DELETE /api/v1/admin/recipes/{recipe} carries the recipe id as a required UUID
// path parameter and an optional If-Match header for optimistic concurrency.
// No query parameters are declared.
// It has no request body and its role floor is admin (x-min-role).
struct DeleteRecipeRequest {
    method: Method,
    path: String,
    headers: DeleteRecipeHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteRecipeHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The RecipeId path parameter is a string in uuid format
// (components/parameters/RecipeId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct RecipeId(String);

impl Serialize for RecipeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for RecipeId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("recipe must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"recipe": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DeleteRecipePath {
    recipe: RecipeId,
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

// The contract's synthetic example for the RecipeId parameter.
const RECIPE_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

#[test]
fn delete_recipe_request_matches_contract() {
    let path_params = DeleteRecipePath {
        recipe: RecipeId(RECIPE_EXAMPLE.into()),
    };
    let request = DeleteRecipeRequest {
        method: Method::DELETE,
        path: format!("/api/v1/admin/recipes/{RECIPE_EXAMPLE}"),
        headers: DeleteRecipeHeaders {
            if_match: Some("\"recipe-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::DELETE);
    assert_eq!(
        request.path,
        "/api/v1/admin/recipes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed recipe parameter under the /api/v1 prefix.
    assert!(request.path.ends_with(&path_params.recipe.0));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"recipe-v1\""}));
    assert_eq!(
        serde_json::from_value::<DeleteRecipeHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(DeleteRecipeHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<DeleteRecipeHeaders>(json!({"If-Match": 42})).is_err());
    assert!(serde_json::from_value::<DeleteRecipeHeaders>(json!({"If-Match": null})).is_err());
}

#[test]
fn delete_recipe_path_parameter_matches_contract() {
    let path_params = DeleteRecipePath {
        recipe: RecipeId(RECIPE_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"recipe": RECIPE_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<DeleteRecipePath>(encoded.clone()).unwrap(),
        path_params
    );
    // recipe is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("recipe");
    assert!(serde_json::from_value::<DeleteRecipePath>(missing).is_err());
    // Only a UUID string is a valid recipe id; wrong types and malformed ids fail.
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
        value["recipe"] = invalid.clone();
        assert!(
            serde_json::from_value::<DeleteRecipePath>(value).is_err(),
            "invalid recipe {invalid}"
        );
    }
    assert!(serde_json::from_value::<DeleteRecipePath>(json!(null)).is_err());
}

struct NoContentResponse {
    status: StatusCode,
    body: Option<()>,
}

#[test]
fn delete_recipe_success_response_matches_contract() {
    let response = NoContentResponse {
        status: StatusCode::NO_CONTENT,
        body: None,
    };
    assert_eq!(response.status.as_u16(), 204);
    assert!(response.body.is_none());
}

#[test]
fn delete_recipe_problem_responses_match_contract() {
    for (status, code, kind, title, wire_code) in [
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
            StatusCode::CONFLICT,
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
        ),
        (
            StatusCode::PRECONDITION_FAILED,
            ErrorCode::PreconditionFailed,
            "precondition-failed",
            "Precondition Failed",
            "PRECONDITION_FAILED",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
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
        let problem_type = format!("https://nephos.dev/problems/{kind}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": wire_code})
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

    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);
    assert_eq!(
        serde_json::to_value(rate_limited).unwrap()["retry_after_s"],
        30
    );
}
