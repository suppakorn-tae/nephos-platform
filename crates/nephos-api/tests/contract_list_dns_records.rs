//! Verify listDnsRecords request and response fixtures against the API contract.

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
struct ListDnsRecordsRequest {
    method: Method,
    path: String,
    query: ListDnsRecordsQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DnsRecordPath {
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
struct ListDnsRecordsQuery {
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
    #[serde(
        rename = "type",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    record_type: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    source: Option<Source>,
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
#[serde(rename_all = "lowercase")]
enum Source {
    Automatic,
    User,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
enum RecordType {
    A,
    #[serde(rename = "AAAA")]
    Aaaa,
    #[serde(rename = "CNAME")]
    Cname,
    #[serde(rename = "TXT")]
    Txt,
    #[serde(rename = "SRV")]
    Srv,
    #[serde(rename = "PTR")]
    Ptr,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DnsRecord {
    #[serde(deserialize_with = "uuid")]
    id: String,
    #[serde(deserialize_with = "uuid")]
    vpc_id: String,
    name: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    fqdn: Option<String>,
    #[serde(rename = "type")]
    record_type: RecordType,
    value: String,
    ttl: i64,
    source: Source,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_by: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_at: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// DnsRecordList combines Page with a required array of records.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DnsRecordList {
    items: Vec<DnsRecord>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn record_fixture(record_type: &str) -> serde_json::Value {
    json!({"id": PROJECT, "vpc_id": VPC, "name": "synthetic", "fqdn": "synthetic.example",
        "type": record_type, "value": "synthetic-value", "ttl": 300, "source": "user",
        "created_by": {"id": PROJECT, "name": "synthetic-user"},
        "created_at": "2026-12-19T08:22:00Z", "etag": "\"record-v1\""})
}

#[test]
fn request_matches_contract() {
    let path = DnsRecordPath {
        project: PROJECT.into(),
        vpc: VPC.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT, "vpc": VPC}));
    assert_eq!(
        serde_json::from_value::<DnsRecordPath>(encoded).unwrap(),
        path
    );
    let request = ListDnsRecordsRequest {
        method: Method::GET,
        path: format!(
            "/api/v1/projects/{}/vpcs/{}/dns-records",
            path.project, path.vpc
        ),
        query: ListDnsRecordsQuery {
            page_size: Some(50),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("name asc".into()),
            record_type: Some("A".into()),
            source: Some(Source::Automatic),
            q: Some("synthetic".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/dns-records")
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size":50,"page_token":"synthetic-next-page","order_by":"name asc","type":"A","source":"automatic","q":"synthetic"})
    );
    assert_eq!(
        serde_json::from_value::<ListDnsRecordsQuery>(encoded).unwrap(),
        request.query
    );
}

#[test]
fn query_accepts_optional_parameters_and_boundaries() {
    for query in [
        json!({}),
        json!({"page_size":1}),
        json!({"page_size":500}),
        json!({"page_token":""}),
        json!({"order_by":"name"}),
        json!({"order_by":"name asc"}),
        json!({"order_by":"created_at desc"}),
        json!({"type":"other"}),
        json!({"type":""}),
        json!({"source":"automatic"}),
        json!({"source":"user"}),
        json!({"q":""}),
        json!({"q":"é".repeat(128)}),
    ] {
        let decoded = serde_json::from_value::<ListDnsRecordsQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn path_rejects_missing_and_invalid_parameters() {
    for field in ["project", "vpc"] {
        let mut path = json!({"project":PROJECT,"vpc":VPC});
        path.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<DnsRecordPath>(path).is_err());
        for invalid in [
            json!(null),
            json!(42),
            json!(false),
            json!(""),
            json!("not-a-uuid"),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
            json!("g193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        ] {
            let mut path = json!({"project":PROJECT,"vpc":VPC});
            path[field] = invalid;
            assert!(
                serde_json::from_value::<DnsRecordPath>(path).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn query_rejects_invalid_parameters() {
    for query in [
        json!({"page_size":0}),
        json!({"page_size":501}),
        json!({"page_size":1.5}),
        json!({"page_size":"50"}),
        json!({"page_size":null}),
        json!({"page_token":42}),
        json!({"page_token":null}),
        json!({"order_by":42}),
        json!({"order_by":null}),
        json!({"order_by":""}),
        json!({"order_by":"Name"}),
        json!({"order_by":"name2"}),
        json!({"order_by":"name sideways"}),
        json!({"order_by":"name  asc"}),
        json!({"type":null}),
        json!({"type":42}),
        json!({"source":null}),
        json!({"source":42}),
        json!({"source":"other"}),
        json!({"q":null}),
        json!({"q":42}),
        json!({"q":"x".repeat(129)}),
    ] {
        assert!(
            serde_json::from_value::<ListDnsRecordsQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let items: Vec<_> = ["A", "AAAA", "CNAME", "TXT", "SRV", "PTR"]
        .into_iter()
        .map(record_fixture)
        .collect();
    let fixture = json!({"items":items,"total_size":6,"next_page_token":"synthetic-next-page"});
    let decoded = serde_json::from_value::<DnsRecordList>(fixture.clone()).unwrap();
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
        json!({"items":[],"total_size":0}),
        json!({"items":[],"total_size":0,"next_page_token":null}),
    ] {
        let decoded = serde_json::from_value::<DnsRecordList>(page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
}

#[test]
fn record_list_rejects_invalid_shapes() {
    for value in [
        json!({"total_size":0}),
        json!({"items":[]}),
        json!({"items":{},"total_size":0}),
        json!({"items":[],"total_size":"0"}),
        json!({"items":[],"total_size":0,"next_page_token":42}),
    ] {
        assert!(serde_json::from_value::<DnsRecordList>(value).is_err());
    }
    let fixture = record_fixture("A");
    for field in ["id", "vpc_id", "name", "type", "value", "ttl", "source"] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DnsRecord>(item).is_err(),
            "missing {field}"
        );
    }
    for field in ["fqdn", "created_by", "created_at", "etag"] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DnsRecord>(item).is_ok(),
            "optional {field}"
        );
    }
    let mut nullable = fixture.clone();
    nullable["created_by"] = json!(null);
    nullable["created_at"] = json!(null);
    let decoded = serde_json::from_value::<DnsRecord>(nullable.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), nullable);
    for (field, invalid) in [
        ("id", json!("bad")),
        ("vpc_id", json!("bad")),
        ("name", json!(null)),
        ("fqdn", json!(null)),
        ("type", json!("MX")),
        ("value", json!(42)),
        ("ttl", json!(1.5)),
        ("source", json!("other")),
        ("created_by", json!({"id":"bad","name":"user"})),
        ("created_at", json!(42)),
        ("etag", json!(null)),
    ] {
        let mut item = fixture.clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<DnsRecord>(item).is_err(),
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
