//! Verify createRecipe request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// POST /admin/recipes has no path parameters and requires the admin role.
struct CreateRecipeRequest {
    method: Method,
    path: &'static str,
    headers: CreateRecipeHeaders,
    body: RecipeCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateRecipeHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("idempotency key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn recipe_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut bytes = value.bytes();
    if !bytes.next().is_some_and(|b| b.is_ascii_lowercase())
        || !bytes.all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(D::Error::custom("invalid recipe name"));
    }
    Ok(value)
}

fn vendor<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = Option::<String>::deserialize(deserializer)?;
    if value.as_ref().is_some_and(|v| {
        v.len() != 4
            || !v
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    }) {
        return Err(D::Error::custom("invalid PCI vendor"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RecipeCreate {
    #[serde(deserialize_with = "recipe_name")]
    name: String,
    title: String,
    file: String,
    #[serde(
        default,
        deserialize_with = "vendor",
        skip_serializing_if = "Option::is_none"
    )]
    suggest_pci_vendor: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Recipe {
    id: String,
    name: String,
    title: String,
    versions: Vec<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    offered_versions: Option<Vec<String>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    works_on: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    suggest_pci_vendor: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    updated_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreatedHeaders {
    #[serde(
        rename = "Location",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    location: Option<String>,
    #[serde(
        rename = "ETag",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn create_recipe_request_matches_contract() {
    let request = CreateRecipeRequest {
        method: Method::POST,
        path: "/api/v1/admin/recipes",
        headers: CreateRecipeHeaders {
            idempotency_key: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        },
        body: RecipeCreate {
            name: "synthetic-recipe-1".into(),
            title: "Synthetic recipe".into(),
            file: "versions: []".into(),
            suggest_pci_vendor: Some("10de".into()),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/recipes");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"})
    );
    assert_eq!(
        serde_json::from_value::<CreateRecipeHeaders>(headers).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"name": "synthetic-recipe-1", "title": "Synthetic recipe", "file": "versions: []", "suggest_pci_vendor": "10de"})
    );
    assert_eq!(
        serde_json::from_value::<RecipeCreate>(body).unwrap(),
        request.body
    );
}

#[test]
fn create_recipe_headers_match_contract() {
    assert!(serde_json::from_value::<CreateRecipeHeaders>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<CreateRecipeHeaders>(json!({"Idempotency-Key": "x".repeat(255)}))
            .is_ok()
    );
    for invalid in [json!(null), json!(42), json!("x".repeat(256))] {
        assert!(
            serde_json::from_value::<CreateRecipeHeaders>(json!({"Idempotency-Key": invalid}))
                .is_err()
        );
    }
}

#[test]
fn create_recipe_body_validation_matches_contract() {
    let body = json!({"name": "recipe-1", "title": "Recipe", "file": "versions: []", "suggest_pci_vendor": "10de"});
    for field in ["name", "title", "file"] {
        let mut value = body.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<RecipeCreate>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("name", json!("")),
        ("name", json!("1recipe")),
        ("name", json!("Recipe")),
        ("name", json!("recipe_1")),
        ("name", json!(42)),
        ("title", json!(null)),
        ("title", json!(42)),
        ("file", json!(false)),
        ("file", json!(null)),
        ("suggest_pci_vendor", json!("10DE")),
        ("suggest_pci_vendor", json!("abc")),
        ("suggest_pci_vendor", json!("gggg")),
        ("suggest_pci_vendor", json!(42)),
    ] {
        let mut value = body.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<RecipeCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut value = body.clone();
    value["suggest_pci_vendor"] = json!(null);
    assert!(serde_json::from_value::<RecipeCreate>(value).is_ok());
    let mut value = body;
    value.as_object_mut().unwrap().remove("suggest_pci_vendor");
    assert!(serde_json::from_value::<RecipeCreate>(value).is_ok());
    assert!(serde_json::from_value::<RecipeCreate>(json!(null)).is_err());
}

#[test]
fn create_recipe_success_matches_contract() {
    let fixture = Recipe {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        name: "synthetic-recipe".into(),
        title: "Synthetic recipe".into(),
        versions: vec!["1.0".into()],
        offered_versions: Some(vec!["1.0".into()]),
        works_on: Some(vec!["synthetic-linux".into()]),
        suggest_pci_vendor: Some("10de".into()),
        updated_at: Some("2026-12-19T08:22:00Z".into()),
        etag: Some("\"recipe-v1\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"id":"0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name":"synthetic-recipe", "title":"Synthetic recipe", "versions":["1.0"], "offered_versions":["1.0"], "works_on":["synthetic-linux"], "suggest_pci_vendor":"10de", "updated_at":"2026-12-19T08:22:00Z", "etag":"\"recipe-v1\""})
    );
    assert_eq!(
        serde_json::from_value::<Recipe>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    // Both response headers are declared as strings.
    let headers = CreatedHeaders {
        location: Some("/api/v1/admin/recipes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        etag: Some("\"recipe-v1\"".into()),
    };
    let encoded_headers = serde_json::to_value(&headers).unwrap();
    assert_eq!(
        encoded_headers,
        json!({"Location": "/api/v1/admin/recipes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "ETag": "\"recipe-v1\""})
    );
    assert_eq!(
        serde_json::from_value::<CreatedHeaders>(encoded_headers).unwrap(),
        headers
    );
    for field in ["Location", "ETag"] {
        assert!(serde_json::from_value::<CreatedHeaders>(json!({(field): 42})).is_err());
    }
    for field in ["id", "name", "title", "versions"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Recipe>(value).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("title", json!(null)),
        ("versions", json!([42])),
        ("offered_versions", json!(null)),
        ("works_on", json!([false])),
        ("suggest_pci_vendor", json!(42)),
        ("updated_at", json!(null)),
        ("etag", json!(null)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Recipe>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut value = encoded;
    value["suggest_pci_vendor"] = json!(null);
    assert!(serde_json::from_value::<Recipe>(value).is_ok());
}

#[test]
fn create_recipe_problem_responses_match_contract() {
    let fixtures = [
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
            ErrorCode::AlreadyExists,
            "already-exists",
            "Already Exists",
            "ALREADY_EXISTS",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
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
    ];
    for (status, code, slug, title, code_text) in fixtures {
        let uri = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&uri, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": code_text});
        if fixture.retry_after_s.is_some() {
            expected["retry_after_s"] = json!(30);
        }
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        for field in ["type", "title", "status", "code"] {
            let mut value = encoded.clone();
            value.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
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
