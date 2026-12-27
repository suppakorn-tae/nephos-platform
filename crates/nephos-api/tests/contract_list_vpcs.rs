//! Verify listVpcs request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

// The read-only GET requires at least the viewer role and has no request body.
struct ListVpcsRequest {
    method: Method,
    path: String,
    query: ListVpcsQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcPath {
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
        return Err(D::Error::custom("expected UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListVpcsQuery {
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
    #[serde(
        default,
        deserialize_with = "query_text",
        skip_serializing_if = "Option::is_none"
    )]
    q: Option<String>,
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

// Mirrors the shared OrderBy pattern ^[a-z_]+( (asc|desc))?$.
fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value.as_str(), None),
    };
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn query_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 128 {
        return Err(D::Error::custom("q must be at most 128 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum VpcState {
    RecordOnly,
    Active,
    InConflict,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Vpc {
    #[serde(deserialize_with = "uuid")]
    id: String,
    #[serde(deserialize_with = "uuid")]
    project_id: String,
    name: String,
    cidr: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vni: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_default: Option<bool>,
    state: VpcState,
    owner_project: Ref,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    shared_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    peered_with: Option<Vec<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    subnet_count: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcList {
    items: Vec<Vpc>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn vpc_fixture() -> serde_json::Value {
    json!({
        "id": VPC, "project_id": PROJECT, "name": "synthetic-vpc",
        "cidr": "10.20.0.0/16", "vni": 100, "is_default": false,
        "state": "active", "owner_project": {"id": PROJECT, "name": "owner"},
        "shared_with": [{"id": VPC, "name": "recipient"}],
        "peered_with": [], "subnet_count": 1,
        "created_by": {"id": VPC, "name": "synthetic-user"},
        "created_at": "2026-12-19T08:22:00Z", "etag": "\"vpc-v1\""
    })
}

#[test]
fn request_matches_contract() {
    let path = VpcPath {
        project: PROJECT.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT}));
    assert_eq!(serde_json::from_value::<VpcPath>(encoded).unwrap(), path);
    let request = ListVpcsRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{}/vpcs", path.project),
        query: ListVpcsQuery {
            page_size: Some(50),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("name asc".into()),
            q: Some("synthetic".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/vpcs"
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 50, "page_token": "synthetic-next-page", "order_by": "name asc", "q": "synthetic"})
    );
    assert_eq!(
        serde_json::from_value::<ListVpcsQuery>(encoded).unwrap(),
        request.query
    );
}

#[test]
fn query_accepts_optional_parameters_and_boundaries() {
    for query in [
        json!({}),
        json!({"page_size": 1}),
        json!({"page_size": 500}),
        json!({"page_token": ""}),
        json!({"order_by": "name"}),
        json!({"order_by": "name asc"}),
        json!({"order_by": "created_at desc"}),
        json!({"q": ""}),
        json!({"q": "é".repeat(128)}),
    ] {
        let decoded = serde_json::from_value::<ListVpcsQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn path_rejects_missing_and_invalid_project() {
    assert!(serde_json::from_value::<VpcPath>(json!({})).is_err());
    for invalid in [
        json!(null),
        json!(42),
        json!(false),
        json!(""),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("g193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
    ] {
        assert!(serde_json::from_value::<VpcPath>(json!({"project": invalid})).is_err());
    }
}

#[test]
fn query_rejects_invalid_parameters() {
    for query in [
        json!({"page_size": 0}),
        json!({"page_size": 501}),
        json!({"page_size": 1.5}),
        json!({"page_size": "50"}),
        json!({"page_size": null}),
        json!({"page_token": 42}),
        json!({"page_token": null}),
        json!({"order_by": 42}),
        json!({"order_by": null}),
        json!({"order_by": ""}),
        json!({"order_by": "Name"}),
        json!({"order_by": "name2"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": "name  asc"}),
        json!({"q": null}),
        json!({"q": 42}),
        json!({"q": "x".repeat(129)}),
    ] {
        assert!(
            serde_json::from_value::<ListVpcsQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = json!({"items": [vpc_fixture()], "total_size": 2, "next_page_token": "synthetic-next-page"});
    let decoded = serde_json::from_value::<VpcList>(fixture.clone()).unwrap();
    assert_eq!(serde_json::to_value(&decoded).unwrap(), fixture);
    let response = (
        StatusCode::OK,
        [(CONTENT_TYPE, "application/json")],
        serde_json::to_vec(&decoded).unwrap(),
    )
        .into_response();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");
    for page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let decoded = serde_json::from_value::<VpcList>(page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
}

#[test]
fn vpc_list_rejects_invalid_shapes() {
    for invalid in [
        json!({"total_size": 0}),
        json!({"items": []}),
        json!({"items": {}, "total_size": 0}),
        json!({"items": [], "total_size": "0"}),
        json!({"items": [], "total_size": 0, "next_page_token": 42}),
    ] {
        assert!(serde_json::from_value::<VpcList>(invalid).is_err());
    }
    let fixture = vpc_fixture();
    for field in [
        "id",
        "project_id",
        "name",
        "cidr",
        "state",
        "owner_project",
        "created_at",
    ] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(item).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "vni",
        "is_default",
        "shared_with",
        "peered_with",
        "subnet_count",
        "created_by",
        "etag",
    ] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Vpc>(item).is_ok(),
            "optional {field}"
        );
    }
    let mut nullable = fixture.clone();
    nullable["created_by"] = json!(null);
    assert!(serde_json::from_value::<Vpc>(nullable).is_ok());
    for state in ["record_only", "active", "in_conflict"] {
        let mut item = fixture.clone();
        item["state"] = json!(state);
        assert!(serde_json::from_value::<Vpc>(item).is_ok());
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("project_id", json!("bad")),
        ("name", json!(42)),
        ("cidr", json!(null)),
        ("state", json!("shared")),
        ("owner_project", json!({"id": "bad", "name": "owner"})),
        ("shared_with", json!(null)),
        ("peered_with", json!([{"id": VPC}])),
        ("vni", json!(null)),
        ("is_default", json!("true")),
        ("subnet_count", json!("1")),
        ("created_by", json!({})),
        ("created_at", json!(42)),
        ("etag", json!(null)),
    ] {
        let mut item = fixture.clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<Vpc>(item).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    // A missing or expired session yields 401. A caller below the viewer
    // role floor can receive 403, and a missing or hidden project yields 404.
    for (status, code, kind, title, expected_code) in [
        (
            400,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            401,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            401,
            ErrorCode::SessionExpired,
            "session-expired",
            "Session Expired",
            "SESSION_EXPIRED",
        ),
        (
            403,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            403,
            ErrorCode::CsrfMismatch,
            "csrf-mismatch",
            "CSRF Mismatch",
            "CSRF_MISMATCH",
        ),
        (
            404,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            429,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (500, ErrorCode::Internal, "internal", "Internal", "INTERNAL"),
        (
            504,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{kind}");
        let mut fixture = Problem::new(
            &problem_type,
            title,
            StatusCode::from_u16(status).unwrap(),
            code,
        );
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status,
            "code": expected_code
        });
        match code {
            ErrorCode::InvalidArgument => {
                let message = "page_size must be between 1 and 500";
                fixture.violations = Some(vec![Violation {
                    field: None,
                    code,
                    message: message.into(),
                    limit: Some(500.into()),
                    requested: Some(501.into()),
                    used: None,
                }]);
                expected["violations"] = json!([{
                    "code": "INVALID_ARGUMENT",
                    "message": message,
                    "limit": 500,
                    "requested": 501
                }]);
            }
            ErrorCode::RateLimited => {
                fixture.retry_after_s = Some(30);
                expected["retry_after_s"] = json!(30);
            }
            _ => {}
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        let response = fixture.into_response();
        assert_eq!(response.status().as_u16(), status);
        assert_eq!(response.headers()[CONTENT_TYPE], "application/problem+json");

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
