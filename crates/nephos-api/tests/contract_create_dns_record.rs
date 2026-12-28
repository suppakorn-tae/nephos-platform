//! Verify createDnsRecord request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const VPC: &str = "00000000-0000-7000-8000-000000000002";
const RECORD: &str = "00000000-0000-7000-8000-000000000003";
const KEY: &str = "fixture-dns-key";

// This POST is a member-level write inside a VPC.
struct CreateRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: RecordCreate,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID"));
    }
    Ok(value)
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 253 {
        return Err(D::Error::custom("name exceeds 253 characters"));
    }
    Ok(value)
}

fn ttl<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=86400).contains(&value) {
        return Err(D::Error::custom("ttl must be between 1 and 86400"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    vpc: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RequestHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
enum CreateType {
    A,
    #[serde(rename = "AAAA")]
    Aaaa,
    #[serde(rename = "CNAME")]
    Cname,
    #[serde(rename = "TXT")]
    Txt,
    #[serde(rename = "SRV")]
    Srv,
}

// DnsRecordCreate is open to additional properties.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RecordCreate {
    #[serde(deserialize_with = "name")]
    name: String,
    #[serde(rename = "type")]
    record_type: CreateType,
    value: String,
    #[serde(
        default,
        deserialize_with = "ttl",
        skip_serializing_if = "Option::is_none"
    )]
    ttl: Option<i64>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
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
#[serde(rename_all = "lowercase")]
enum Source {
    Automatic,
    User,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Record {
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
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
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

fn body() -> Value {
    json!({"name": "api", "type": "A", "value": "192.0.2.10", "ttl": 300})
}

#[test]
fn create_request_matches_contract() {
    let path = json!({"project": PROJECT, "vpc": VPC});
    let params: Path = serde_json::from_value(path.clone()).unwrap();
    assert_eq!(serde_json::to_value(&params).unwrap(), path);
    let request = CreateRequest {
        method: Method::POST,
        path: format!(
            "/api/v1/projects/{}/vpcs/{}/dns-records",
            params.project, params.vpc
        ),
        content_type: "application/json",
        headers: RequestHeaders {
            idempotency_key: Some(KEY.into()),
        },
        body: serde_json::from_value(body()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/dns-records")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key": KEY})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body());
}

#[test]
fn path_parameters_are_required_uuids() {
    for field in ["project", "vpc"] {
        let mut missing = json!({"project": PROJECT, "vpc": VPC});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<Path>(missing).is_err());
        for invalid in [json!(null), json!(42), json!("not-a-uuid")] {
            let mut path = json!({"project": PROJECT, "vpc": VPC});
            path[field] = invalid;
            assert!(serde_json::from_value::<Path>(path).is_err());
        }
    }
}

#[test]
fn optional_header_and_ttl_can_be_omitted() {
    let headers: RequestHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    let minimal = json!({"name": "api", "type": "A", "value": "192.0.2.10"});
    let record: RecordCreate = serde_json::from_value(minimal.clone()).unwrap();
    assert_eq!(serde_json::to_value(record).unwrap(), minimal);
    assert!(
        serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": "a".repeat(255)}))
            .is_ok()
    );
    for invalid in [json!(null), json!(42), json!("a".repeat(256))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": invalid})).is_err()
        );
    }
}

#[test]
fn body_requires_members_and_correct_types() {
    for field in ["name", "type", "value"] {
        let mut missing = body();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<RecordCreate>(missing).is_err());
    }
    for field in ["name", "type", "value", "ttl"] {
        for invalid in [
            json!(null),
            json!([]),
            json!(true),
            if field == "ttl" {
                json!("300")
            } else {
                json!(42)
            },
        ] {
            let mut value = body();
            value[field] = invalid;
            assert!(serde_json::from_value::<RecordCreate>(value).is_err());
        }
    }
}

#[test]
fn body_respects_type_name_and_ttl_constraints() {
    for kind in ["A", "AAAA", "CNAME", "TXT", "SRV"] {
        let mut value = body();
        value["type"] = json!(kind);
        assert!(serde_json::from_value::<RecordCreate>(value).is_ok());
    }
    for kind in ["MX", "NS", "PTR", "unknown"] {
        let mut value = body();
        value["type"] = json!(kind);
        assert!(serde_json::from_value::<RecordCreate>(value).is_err());
    }
    for (length, valid) in [(0, true), (253, true), (254, false)] {
        let mut value = body();
        value["name"] = json!("a".repeat(length));
        assert_eq!(serde_json::from_value::<RecordCreate>(value).is_ok(), valid);
    }
    for (seconds, valid) in [(0, false), (1, true), (86400, true), (86401, false)] {
        let mut value = body();
        value["ttl"] = json!(seconds);
        assert_eq!(serde_json::from_value::<RecordCreate>(value).is_ok(), valid);
    }
}

#[test]
fn body_allows_additional_members_and_unrestricted_strings() {
    let value =
        json!({"name": "not a dns pattern!", "type": "A", "value": "not an ip", "extra": true});
    let record: RecordCreate = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(serde_json::to_value(record).unwrap(), value);
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id": RECORD, "vpc_id": VPC, "name": "api", "fqdn": "api.example", "type": "A", "value": "192.0.2.10", "ttl": 300, "source": "user", "created_by": {"id": PROJECT, "name": "fixture-user"}, "created_at": "2026-12-19T08:22:00Z", "etag": "\"record-v1\""});
    let record: Record = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location": format!("/api/v1/projects/{PROJECT}/vpcs/{VPC}/dns-records/{RECORD}"), "ETag": "\"record-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(serde_json::to_value(record).unwrap(), body);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    for field in ["id", "vpc_id", "name", "type", "value", "ttl", "source"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<Record>(missing).is_err());
    }
}

#[test]
fn response_optional_members_and_headers_can_be_omitted_or_nullable() {
    let minimal = json!({"id": RECORD, "vpc_id": VPC, "name": "api", "type": "PTR", "value": "fixture", "ttl": 300, "source": "automatic"});
    let record: Record = serde_json::from_value(minimal.clone()).unwrap();
    assert_eq!(serde_json::to_value(record).unwrap(), minimal);
    let headers: CreatedHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    let mut nullable = minimal;
    nullable["created_by"] = json!(null);
    nullable["created_at"] = json!(null);
    let record: Record = serde_json::from_value(nullable.clone()).unwrap();
    assert_eq!(serde_json::to_value(record).unwrap(), nullable);
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_includes_violations() {
    let mut fixture = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    fixture.violations = Some(vec![Violation {
        field: Some("/name".into()),
        code: ErrorCode::InvalidArgument,
        message: "Expected a name.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type": "https://nephos.dev/problems/invalid-argument", "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT", "violations": [{"field": "/name", "code": "INVALID_ARGUMENT", "message": "Expected a name."}]}),
    );
}

#[test]
fn declared_problem_responses_match_contract() {
    for (status, code, slug, title, code_text, retry) in [
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
            None,
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
            None,
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
            None,
        ),
        (
            StatusCode::CONFLICT,
            ErrorCode::AlreadyExists,
            "already-exists",
            "Already Exists",
            "ALREADY_EXISTS",
            None,
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
            None,
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::UnsupportedRecordType,
            "unsupported-record-type",
            "Unsupported Record Type",
            "UNSUPPORTED_RECORD_TYPE",
            None,
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
            Some(30),
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
            Some(15),
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
            None,
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
            None,
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let mut fixture = Problem::new(&problem_type, title, status, code);
        fixture.retry_after_s = retry;
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
