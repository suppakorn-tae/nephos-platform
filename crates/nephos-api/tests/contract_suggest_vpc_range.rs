//! Verify suggestVpcRange request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// This viewer-level GET has no body; skip is an exploded array query parameter.
struct SuggestRequest {
    method: Method,
    path: SuggestPath,
    query: SuggestQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SuggestPath {
    #[serde(deserialize_with = "uuid")]
    project: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("project must be a UUID string"));
    }
    Ok(value)
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn prefix_length<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(8..=28).contains(&value) {
        return Err(D::Error::custom("prefix_length must be between 8 and 28"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SuggestQuery {
    #[serde(
        default,
        deserialize_with = "prefix_length",
        skip_serializing_if = "Option::is_none"
    )]
    prefix_length: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    skip: Option<Vec<String>>,
}

// CIDR syntax is descriptive; the schema does not specify a format or pattern.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RangeSuggestion {
    cidr: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    first_subnet_cidr: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    reason: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = SuggestRequest {
        method: Method::GET,
        path: SuggestPath {
            project: PROJECT.into(),
        },
        query: SuggestQuery {
            prefix_length: Some(20),
            skip: Some(vec!["10.20.0.0/16".into(), "10.21.0.0/16".into()]),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/vpc-range-suggestion",
            request.path.project
        ),
        format!("/api/v1/projects/{PROJECT}/vpc-range-suggestion")
    );
    assert!(request.body.is_none());
    let path = json!({"project": PROJECT});
    let query = json!({"prefix_length": 20, "skip": ["10.20.0.0/16", "10.21.0.0/16"]});
    assert_eq!(serde_json::to_value(&request.path).unwrap(), path);
    assert_eq!(
        serde_json::from_value::<SuggestPath>(path).unwrap(),
        request.path
    );
    assert_eq!(serde_json::to_value(&request.query).unwrap(), query);
    assert_eq!(
        serde_json::from_value::<SuggestQuery>(query).unwrap(),
        request.query
    );
    let skip = request.query.skip.unwrap();
    assert_eq!(
        format!("prefix_length=20&skip={}&skip={}", skip[0], skip[1]),
        "prefix_length=20&skip=10.20.0.0/16&skip=10.21.0.0/16"
    );
}

#[test]
fn invalid_project_path_is_rejected() {
    for value in [
        json!({}),
        json!({"project": "not-a-uuid"}),
        json!({"project": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"}),
        json!({"project": 42}),
        json!({"project": null}),
    ] {
        assert!(serde_json::from_value::<SuggestPath>(value).is_err());
    }
}

#[test]
fn query_parameters_match_declared_constraints() {
    let empty: SuggestQuery = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(empty).unwrap(), json!({}));
    // Omission invokes the declared default of 16; the fixture preserves omission.
    for prefix in [8, 16, 28] {
        assert!(serde_json::from_value::<SuggestQuery>(json!({"prefix_length": prefix})).is_ok());
    }
    for value in [
        json!(7),
        json!(29),
        json!(16.5),
        json!("16"),
        json!(null),
        json!(false),
    ] {
        assert!(serde_json::from_value::<SuggestQuery>(json!({"prefix_length": value})).is_err());
    }
    for value in [
        json!(null),
        json!("10.20.0.0/16"),
        json!([42]),
        json!([null]),
    ] {
        assert!(serde_json::from_value::<SuggestQuery>(json!({"skip": value})).is_err());
    }
    assert!(serde_json::from_value::<SuggestQuery>(json!({"skip": ["not-a-cidr"]})).is_ok());
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"cidr": "10.22.0.0/16", "first_subnet_cidr": "10.22.0.0/24", "reason": "Free: no reserved range or visible VPC uses it."});
    let fixture: RangeSuggestion = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(serde_json::to_value(fixture).unwrap(), body);
    assert!(serde_json::from_value::<RangeSuggestion>(json!({})).is_err());
    assert!(serde_json::from_value::<RangeSuggestion>(json!({"cidr": "10.22.0.0/16"})).is_ok());
    for field in ["cidr", "first_subnet_cidr", "reason"] {
        for invalid in [json!(null), json!(42)] {
            let mut value = body.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<RangeSuggestion>(value).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn problem_responses_match_contract() {
    let mut bad_request = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    bad_request.violations = Some(vec![Violation {
        field: None,
        code: ErrorCode::InvalidArgument,
        message: "Invalid prefix_length".into(),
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
    for (fixture, expected) in [
        (
            bad_request,
            json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT","violations":[{"code":"INVALID_ARGUMENT","message":"Invalid prefix_length"}]}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/unauthenticated",
                "Unauthenticated",
                StatusCode::UNAUTHORIZED,
                ErrorCode::Unauthenticated,
            ),
            json!({"type":"https://nephos.dev/problems/unauthenticated","title":"Unauthenticated","status":401,"code":"UNAUTHENTICATED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/permission-denied",
                "Permission Denied",
                StatusCode::FORBIDDEN,
                ErrorCode::PermissionDenied,
            ),
            json!({"type":"https://nephos.dev/problems/permission-denied","title":"Permission Denied","status":403,"code":"PERMISSION_DENIED"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/not-found",
                "Not Found",
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
            ),
            json!({"type":"https://nephos.dev/problems/not-found","title":"Not Found","status":404,"code":"NOT_FOUND"}),
        ),
        (
            rate_limited,
            json!({"type":"https://nephos.dev/problems/rate-limited","title":"Rate Limited","status":429,"code":"RATE_LIMITED","retry_after_s":30}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/internal",
                "Internal",
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::Internal,
            ),
            json!({"type":"https://nephos.dev/problems/internal","title":"Internal","status":500,"code":"INTERNAL"}),
        ),
        (
            Problem::new(
                "https://nephos.dev/problems/deadline-exceeded",
                "Deadline Exceeded",
                StatusCode::GATEWAY_TIMEOUT,
                ErrorCode::DeadlineExceeded,
            ),
            json!({"type":"https://nephos.dev/problems/deadline-exceeded","title":"Deadline Exceeded","status":504,"code":"DEADLINE_EXCEEDED"}),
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
    }
}
