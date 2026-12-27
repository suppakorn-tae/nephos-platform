//! Verify listRecipes request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /recipes has no path parameters, declared request headers, or body.
struct ListRecipesRequest {
    method: Method,
    path: &'static str,
    query: ListRecipesQuery,
    body: Option<()>,
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListRecipesQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    page_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "order_by",
        skip_serializing_if = "Option::is_none"
    )]
    order_by: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut parts = value.split(' ');
    let field = parts.next().unwrap_or_default();
    let valid_field = !field.is_empty()
        && field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_');
    let valid_direction = matches!(parts.next(), None | Some("asc" | "desc"));
    if !valid_field || !valid_direction || parts.next().is_some() {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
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
struct RecipeList {
    items: Vec<Recipe>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

#[test]
fn list_recipes_request_matches_contract() {
    let request = ListRecipesRequest {
        method: Method::GET,
        path: "/api/v1/recipes",
        query: ListRecipesQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/recipes");
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc"})
    );
    assert_eq!(
        serde_json::from_value::<ListRecipesQuery>(encoded).unwrap(),
        request.query
    );
    assert_eq!(
        serde_json::from_value::<ListRecipesQuery>(json!({})).unwrap(),
        ListRecipesQuery::default()
    );
}

#[test]
fn list_recipes_query_validation_matches_contract() {
    for size in [1, 500] {
        assert!(serde_json::from_value::<ListRecipesQuery>(json!({"page_size": size})).is_ok());
    }
    for order in ["name", "created_at asc", "created_at desc"] {
        assert!(serde_json::from_value::<ListRecipesQuery>(json!({"order_by": order})).is_ok());
    }
    for invalid in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": null}),
        json!({"order_by": 42}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name DESC"}),
        json!({"order_by": "name  asc"}),
        json!({"order_by": "name asc extra"}),
    ] {
        assert!(
            serde_json::from_value::<ListRecipesQuery>(invalid.clone()).is_err(),
            "invalid {invalid}"
        );
    }
}

#[test]
fn list_recipes_success_response_matches_contract() {
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let encoded = json!({"items": [{
        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "synthetic",
        "title": "Synthetic recipe", "versions": ["2.0", "1.0"],
        "offered_versions": ["2.0"], "works_on": ["linux"],
        "suggest_pci_vendor": "10de", "updated_at": "2026-12-19T08:22:00Z", "etag": "\"v1\""
    }], "next_page_token": "next-page", "total_size": 2});
    let fixture: RecipeList = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(fixture).unwrap(), encoded);
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<RecipeList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "name", "title", "versions"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<RecipeList>(value).is_err(),
            "missing recipe.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("title", json!(42)),
        ("versions", json!([1])),
        ("offered_versions", json!(null)),
        ("works_on", json!([1])),
        ("suggest_pci_vendor", json!(42)),
        ("updated_at", json!(null)),
        ("etag", json!(null)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<RecipeList>(value).is_err(),
            "invalid recipe.{field}"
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
            serde_json::from_value::<RecipeList>(value).is_err(),
            "invalid {field}"
        );
    }
    assert!(
        serde_json::from_value::<RecipeList>(
            json!({"items": [], "total_size": 0, "next_page_token": null})
        )
        .is_ok()
    );
    assert!(serde_json::from_value::<RecipeList>(json!({"items": [{"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "name": "x", "title": "X", "versions": [], "suggest_pci_vendor": null}], "total_size": 1})).is_ok());
}

#[test]
fn list_recipes_problem_responses_match_contract() {
    for (status, code, problem_type, title, expected_code) in [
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
        let uri = format!("https://nephos.dev/problems/{problem_type}");
        let mut fixture = Problem::new(&uri, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected =
            json!({"type": uri, "title": title, "status": status.as_u16(), "code": expected_code});
        if status == StatusCode::TOO_MANY_REQUESTS {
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
            ("code", json!("INVALID")),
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
