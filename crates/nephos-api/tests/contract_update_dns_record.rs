//! Verify updateDnsRecord request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const VPC_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const RECORD_ID: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";
const IF_MATCH: &str = "\"record-v1\"";
const CURRENT_ETAG: &str = "\"record-v2\"";

// The member-role PATCH requires a body and three UUID path parameters.
struct UpdateDnsRecordRequest {
    method: Method,
    path: UpdateDnsRecordPath,
    headers: UpdateHeaders,
    content_type: &'static str,
    body: DnsRecordUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateDnsRecordPath {
    #[serde(deserialize_with = "uuid_string")]
    project: String,
    #[serde(deserialize_with = "uuid_string")]
    vpc: String,
    #[serde(deserialize_with = "uuid_string")]
    record: String,
}

fn uuid_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected a UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn present_nullable<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(deserializer).map(Some)
}

// Both members are optional, so an empty patch is schema-valid. Additional
// properties are open, and the schema declares no format for value.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DnsRecordUpdate {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    value: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_ttl",
        skip_serializing_if = "Option::is_none"
    )]
    ttl: Option<i64>,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

fn optional_ttl<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=86400).contains(&value) {
        return Err(D::Error::custom("ttl must be between 1 and 86400"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "UPPERCASE")]
enum RecordType {
    A,
    Aaaa,
    Cname,
    Txt,
    Srv,
    Ptr,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum RecordSource {
    Automatic,
    User,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DnsRecord {
    id: String,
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
    source: RecordSource,
    #[serde(
        default,
        deserialize_with = "present_nullable",
        skip_serializing_if = "Option::is_none"
    )]
    created_by: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_nullable",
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

#[test]
fn request_matches_contract() {
    for body in [json!({}), json!({"value": "192.0.2.42", "ttl": 600})] {
        let request = UpdateDnsRecordRequest {
            method: Method::PATCH,
            path: serde_json::from_value(
                json!({"project": PROJECT_ID, "vpc": VPC_ID, "record": RECORD_ID}),
            )
            .unwrap(),
            headers: serde_json::from_value(json!({"If-Match": IF_MATCH})).unwrap(),
            content_type: "application/merge-patch+json",
            body: serde_json::from_value(body.clone()).unwrap(),
        };
        assert_eq!(request.method, Method::PATCH);
        assert_eq!(
            format!(
                "/api/v1/projects/{}/vpcs/{}/dns-records/{}",
                request.path.project, request.path.vpc, request.path.record
            ),
            format!("/api/v1/projects/{PROJECT_ID}/vpcs/{VPC_ID}/dns-records/{RECORD_ID}")
        );
        assert_eq!(
            serde_json::to_value(request.path).unwrap(),
            json!({"project": PROJECT_ID, "vpc": VPC_ID, "record": RECORD_ID})
        );
        assert_eq!(
            serde_json::to_value(request.headers).unwrap(),
            json!({"If-Match": IF_MATCH})
        );
        assert_eq!(request.content_type, "application/merge-patch+json");
        assert_eq!(serde_json::to_value(request.body).unwrap(), body);
    }
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<UpdateHeaders>(json!({})).unwrap()).unwrap(),
        json!({})
    );
}

#[test]
fn invalid_parameters_are_rejected() {
    for field in ["project", "vpc", "record"] {
        let mut missing = json!({"project": PROJECT_ID, "vpc": VPC_ID, "record": RECORD_ID});
        missing.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<UpdateDnsRecordPath>(missing).is_err());
        for invalid in [json!("not-a-uuid"), json!(42), json!(null)] {
            let mut path = json!({"project": PROJECT_ID, "vpc": VPC_ID, "record": RECORD_ID});
            path[field] = invalid;
            assert!(serde_json::from_value::<UpdateDnsRecordPath>(path).is_err());
        }
    }
    for invalid in [json!(null), json!(42), json!(false)] {
        assert!(serde_json::from_value::<UpdateHeaders>(json!({"If-Match": invalid})).is_err());
    }
}

#[test]
fn invalid_patch_bodies_are_rejected() {
    for invalid in [json!(null), json!([]), json!("patch"), json!(42)] {
        assert!(serde_json::from_value::<DnsRecordUpdate>(invalid).is_err());
    }
    for invalid in [json!(null), json!(42), json!(false), json!([]), json!({})] {
        assert!(serde_json::from_value::<DnsRecordUpdate>(json!({"value": invalid})).is_err());
    }
    for invalid in [
        json!(null),
        json!("300"),
        json!(false),
        json!(1.5),
        json!(0),
        json!(86401),
    ] {
        assert!(serde_json::from_value::<DnsRecordUpdate>(json!({"ttl": invalid})).is_err());
    }
    for ttl in [1, 86400] {
        assert!(serde_json::from_value::<DnsRecordUpdate>(json!({"ttl": ttl})).is_ok());
    }
}

#[test]
fn unconstrained_patch_members_remain_open() {
    // Type, response-only and unknown members are not forbidden by this schema;
    // neither does it constrain DNS syntax in value.
    let body = json!({"value": "not an IP address", "type": "UNKNOWN", "id": RECORD_ID, "created_at": "not-a-date", "unexpected": true});
    let patch: DnsRecordUpdate = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(patch).unwrap(), body);
}

#[test]
fn success_response_matches_contract() {
    let encoded = json!({"id": RECORD_ID, "vpc_id": VPC_ID, "name": "api", "fqdn": "api.example.test", "type": "A", "value": "192.0.2.42", "ttl": 600, "source": "user", "created_by": {"id": PROJECT_ID, "name": "synthetic-user"}, "created_at": "2026-12-19T08:22:00Z", "etag": CURRENT_ETAG});
    let fixture: DnsRecord = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), encoded);
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        axum::http::HeaderValue::from_str(CURRENT_ETAG).unwrap(),
        CURRENT_ETAG
    );
    for field in ["id", "vpc_id", "name", "type", "value", "ttl", "source"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DnsRecord>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["fqdn", "created_by", "created_at", "etag"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<DnsRecord>(missing).is_ok(),
            "optional {field}"
        );
    }
    for field in ["created_by", "created_at"] {
        let mut nullable = encoded.clone();
        nullable[field] = json!(null);
        assert!(serde_json::from_value::<DnsRecord>(nullable).is_ok());
    }
    let mut unknown_type = encoded;
    unknown_type["type"] = json!("UNKNOWN");
    assert!(serde_json::from_value::<DnsRecord>(unknown_type).is_err());
}
fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_problem_includes_violations() {
    let problem_type = "https://nephos.dev/problems/invalid-argument";
    let mut fixture = Problem::new(
        problem_type,
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    let message = "TTL must be between 1 and 86400.";
    fixture.violations = Some(vec![Violation {
        field: Some("/ttl".into()),
        code: ErrorCode::InvalidArgument,
        message: message.into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Invalid Argument", "status": 400, "code": "INVALID_ARGUMENT",
            "violations": [{"field": "/ttl", "code": "INVALID_ARGUMENT", "message": message}]
        }),
    );
}

#[test]
fn stale_if_match_problem_matches_contract() {
    let problem_type = "https://nephos.dev/problems/precondition-failed";
    let detail = format!("If-Match {IF_MATCH} does not match the current ETag {CURRENT_ETAG}.");
    let mut fixture = Problem::new(
        problem_type,
        "Precondition Failed",
        StatusCode::PRECONDITION_FAILED,
        ErrorCode::PreconditionFailed,
    );
    fixture.detail = Some(detail.clone());
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Precondition Failed", "status": 412,
            "code": "PRECONDITION_FAILED", "detail": detail
        }),
    );
}

#[test]
fn rate_limited_problem_includes_retry_delay() {
    let problem_type = "https://nephos.dev/problems/rate-limited";
    let mut fixture = Problem::new(
        problem_type,
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    fixture.retry_after_s = Some(30);
    assert_problem(
        fixture,
        json!({
            "type": problem_type, "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30
        }),
    );
}

#[test]
fn other_problem_responses_match_contract() {
    for (status, code, slug, title, code_text) in [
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
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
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
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        assert_problem(
            Problem::new(&problem_type, title, status, code),
            json!({
                "type": problem_type, "title": title, "status": status.as_u16(), "code": code_text
            }),
        );
    }
}
