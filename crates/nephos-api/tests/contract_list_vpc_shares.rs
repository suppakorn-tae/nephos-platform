//! Verify listVpcShares request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::json;

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const SHARED_PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const SHARED_BY: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10";
const VPC: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

// The read-only GET requires at least the viewer role and has no request body.
struct ListVpcSharesRequest {
    method: Method,
    path: String,
    query: ListVpcSharesQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcSharePath {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    vpc: String,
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
struct ListVpcSharesQuery {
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcShare {
    project: Ref,
    #[serde(skip_serializing_if = "Option::is_none")]
    shared_by: Option<Ref>,
    shared_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    workload_count: Option<i64>,
}

// VpcShareList combines Page with a required array of VpcShare objects.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct VpcShareList {
    items: Vec<VpcShare>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn vpc_share_page_fixture() -> VpcShareList {
    VpcShareList {
        items: vec![VpcShare {
            project: Ref {
                id: SHARED_PROJECT.into(),
                name: "synthetic-shared-project".into(),
            },
            shared_by: Some(Ref {
                id: SHARED_BY.into(),
                name: "synthetic-user".into(),
            }),
            shared_at: "2026-12-19T08:22:00Z".into(),
            workload_count: Some(3),
        }],
        total_size: 2,
        next_page_token: Some("synthetic-next-page".into()),
    }
}

#[test]
fn request_matches_contract() {
    let path = VpcSharePath {
        project: PROJECT.into(),
        vpc: VPC.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT, "vpc": VPC}));
    assert_eq!(
        serde_json::from_value::<VpcSharePath>(encoded).unwrap(),
        path
    );

    let request = ListVpcSharesRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{}/vpcs/{}/shares", path.project, path.vpc),
        query: ListVpcSharesQuery {
            page_size: Some(1),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("name asc".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/vpcs/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09/shares"
    );
    assert!(request.body.is_none());

    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 1, "page_token": "synthetic-next-page", "order_by": "name asc"})
    );
    assert_eq!(
        serde_json::from_value::<ListVpcSharesQuery>(encoded).unwrap(),
        request.query
    );
}

#[test]
fn query_accepts_optional_parameters_and_boundaries() {
    for query in [
        json!({}),
        json!({"page_size": 1}),
        json!({"page_size": 50}),
        json!({"page_size": 500}),
        json!({"page_token": ""}),
        json!({"order_by": "name"}),
        json!({"order_by": "name asc"}),
        json!({"order_by": "created_at desc"}),
    ] {
        let decoded = serde_json::from_value::<ListVpcSharesQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn path_rejects_missing_and_invalid_ids() {
    for field in ["project", "vpc"] {
        let valid = json!({"project": PROJECT, "vpc": VPC});
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<VpcSharePath>(missing).is_err());
        for invalid in [
            json!(null),
            json!(42),
            json!(false),
            json!(""),
            json!("not-a-uuid"),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
            json!("g193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        ] {
            let mut path = valid.clone();
            path[field] = invalid;
            assert!(
                serde_json::from_value::<VpcSharePath>(path).is_err(),
                "invalid {field}"
            );
        }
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
        json!({"order_by": "PCI_address"}),
        json!({"order_by": "name2"}),
        json!({"order_by": "name sideways"}),
        json!({"order_by": "name  asc"}),
    ] {
        assert!(
            serde_json::from_value::<ListVpcSharesQuery>(query.clone()).is_err(),
            "invalid query parameters {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture = vpc_share_page_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "items": [{
                "project": {"id": SHARED_PROJECT, "name": "synthetic-shared-project"},
                "shared_by": {"id": SHARED_BY, "name": "synthetic-user"},
                "shared_at": "2026-12-19T08:22:00Z",
                "workload_count": 3
            }],
            "total_size": 2,
            "next_page_token": "synthetic-next-page"
        })
    );
    assert_eq!(
        serde_json::from_value::<VpcShareList>(encoded).unwrap(),
        fixture
    );
    let response = (
        StatusCode::OK,
        [(CONTENT_TYPE, "application/json")],
        serde_json::to_vec(&fixture).unwrap(),
    )
        .into_response();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");
    for page in [
        json!({"items": [], "total_size": 0}),
        json!({"items": [], "total_size": 0, "next_page_token": null}),
    ] {
        let decoded = serde_json::from_value::<VpcShareList>(page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
    for shared_by in [None, Some(json!(null))] {
        let mut item = serde_json::to_value(&fixture.items[0]).unwrap();
        match shared_by {
            Some(value) => item["shared_by"] = value,
            None => {
                item.as_object_mut().unwrap().remove("shared_by");
            }
        }
        item.as_object_mut().unwrap().remove("workload_count");
        let decoded = serde_json::from_value::<VpcShare>(item).unwrap();
        assert_eq!(decoded.shared_by, None);
        assert_eq!(decoded.workload_count, None);
    }
}

#[test]
fn share_list_rejects_invalid_shapes() {
    let encoded = serde_json::to_value(vpc_share_page_fixture()).unwrap();
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VpcShareList>(value).is_err(),
            "missing {field}"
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
            serde_json::from_value::<VpcShareList>(value).is_err(),
            "invalid {field}"
        );
    }
    for field in ["project", "shared_at"] {
        let mut item = encoded["items"][0].clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<VpcShare>(item).is_err(),
            "missing share.{field}"
        );
    }
    for (field, invalid) in [
        ("project", json!(null)),
        ("shared_by", json!(42)),
        ("shared_at", json!(42)),
        ("workload_count", json!(null)),
        ("workload_count", json!("3")),
    ] {
        let mut item = encoded["items"][0].clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<VpcShare>(item).is_err(),
            "invalid share.{field}"
        );
    }
    for reference in ["project", "shared_by"] {
        for field in ["id", "name"] {
            let mut item = encoded["items"][0].clone();
            item[reference].as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<VpcShare>(item).is_err(),
                "missing {reference}.{field}"
            );
        }
        for (field, invalid) in [("id", json!("not-a-uuid")), ("name", json!(42))] {
            let mut item = encoded["items"][0].clone();
            item[reference][field] = invalid;
            assert!(
                serde_json::from_value::<VpcShare>(item).is_err(),
                "invalid {reference}.{field}"
            );
        }
    }
}

#[test]
fn problem_responses_match_contract() {
    // A missing or expired session yields 401. A caller below the viewer
    // role floor can receive 403, and a missing or hidden project or VPC yields 404.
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
