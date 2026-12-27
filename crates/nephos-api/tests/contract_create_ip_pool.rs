//! Verify createIpPool request and response fixtures against the API contract.

use std::net::Ipv4Addr;

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const COLLECTION: &str = "/api/v1/admin/ip-pools";
const IDEMPOTENCY_KEY: &str = "00000000-0000-7000-8000-000000000001";
const POOL_ID: &str = "00000000-0000-7000-8000-000000000002";
const NODE_ID: &str = "00000000-0000-7000-8000-000000000003";

const REQUIRED_CREATE_FIELDS: [&str; 5] = [
    "name",
    "subnet_cidr",
    "range_start",
    "range_end",
    "bindings",
];

// The collection POST is an admin-only write with no path parameters.
struct CreateIpPoolRequest {
    method: Method,
    path: &'static str,
    content_type: &'static str,
    headers: CreateIpPoolHeaders,
    body: IpPoolCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateIpPoolHeaders {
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
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn present_non_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
// OpenAPI leaves additional properties open. Keep the request fixtures to
// the declared input fields so they catch accidental submission of extra data.
#[serde(deny_unknown_fields)]
struct IpPoolCreate {
    #[serde(deserialize_with = "pool_name")]
    name: String,
    #[serde(deserialize_with = "ipv4_cidr")]
    subnet_cidr: String,
    range_start: Ipv4Addr,
    range_end: Ipv4Addr,
    #[serde(deserialize_with = "serving_bindings")]
    bindings: Vec<PoolBinding>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    is_default: Option<bool>,
}

fn pool_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut bytes = value.bytes();
    if value.len() > 63
        || !bytes.next().is_some_and(|byte| byte.is_ascii_lowercase())
        || !bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    {
        return Err(D::Error::custom("invalid pool name"));
    }
    Ok(value)
}

fn ipv4_cidr<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (address, prefix) = value
        .split_once('/')
        .ok_or_else(|| D::Error::custom("expected an IPv4 CIDR"))?;
    address.parse::<Ipv4Addr>().map_err(D::Error::custom)?;
    if !prefix.bytes().all(|byte| byte.is_ascii_digit())
        || !prefix.parse::<u8>().is_ok_and(|length| length <= 32)
    {
        return Err(D::Error::custom(
            "expected an IPv4 prefix length of 0 to 32",
        ));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct PoolBinding {
    #[serde(deserialize_with = "uuid")]
    node_id: String,
    #[serde(deserialize_with = "nonblank_interface")]
    interface: String,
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

fn nonblank_interface<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.trim().is_empty() {
        return Err(D::Error::custom("expected a nonblank interface name"));
    }
    Ok(value)
}

fn serving_bindings<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<PoolBinding>, D::Error> {
    let value = Vec::deserialize(deserializer)?;
    if value.is_empty() {
        return Err(D::Error::custom("expected at least one serving interface"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AdminIpPool {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    #[serde(deserialize_with = "ipv4_cidr")]
    subnet_cidr: String,
    range_start: Ipv4Addr,
    range_end: Ipv4Addr,
    is_default: bool,
    nodes: Vec<Ref>,
    #[serde(deserialize_with = "serving_bindings")]
    bindings: Vec<PoolBinding>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    in_use: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    created_at: Option<String>,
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

fn create_body() -> Value {
    json!({
        "name": "fixture-pool-1",
        "subnet_cidr": "192.0.2.0/24",
        "range_start": "192.0.2.10",
        "range_end": "192.0.2.19",
        "bindings": [{"node_id": NODE_ID, "interface": "fixture0"}],
        "is_default": true
    })
}

#[test]
fn create_ip_pool_request_matches_contract() {
    let body = create_body();
    let request = CreateIpPoolRequest {
        method: Method::POST,
        path: COLLECTION,
        content_type: "application/json",
        headers: CreateIpPoolHeaders {
            idempotency_key: Some(IDEMPOTENCY_KEY.into()),
        },
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/ip-pools");
    assert_eq!(request.content_type, "application/json");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"Idempotency-Key": IDEMPOTENCY_KEY}));
    assert_eq!(
        serde_json::from_value::<CreateIpPoolHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(serde_json::to_value(&request.body).unwrap(), body);
}

#[test]
fn idempotency_key_is_optional_and_has_a_length_limit() {
    let absent: CreateIpPoolHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(absent).unwrap(), json!({}));
    assert!(
        serde_json::from_value::<CreateIpPoolHeaders>(json!({"Idempotency-Key": "a".repeat(255)}))
            .is_ok()
    );
    for invalid in [json!(null), json!(42), json!("a".repeat(256))] {
        assert!(
            serde_json::from_value::<CreateIpPoolHeaders>(json!({"Idempotency-Key": invalid}))
                .is_err()
        );
    }
}

#[test]
fn request_body_can_omit_default_pool_flag() {
    let mut omitted = create_body();
    omitted.as_object_mut().unwrap().remove("is_default");
    // Preserve omission on the wire so the server can apply the false default.
    let body: IpPoolCreate = serde_json::from_value(omitted.clone()).unwrap();
    assert_eq!(body.is_default, None);
    assert_eq!(serde_json::to_value(body).unwrap(), omitted);

    omitted["is_default"] = json!(false);
    let body: IpPoolCreate = serde_json::from_value(omitted.clone()).unwrap();
    assert_eq!(body.is_default, Some(false));
    assert_eq!(serde_json::to_value(body).unwrap(), omitted);
}

#[test]
fn request_body_requires_all_required_members() {
    for field in REQUIRED_CREATE_FIELDS {
        let mut body = create_body();
        body.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "missing {field}"
        );
    }
    assert!(serde_json::from_value::<IpPoolCreate>(json!(null)).is_err());
}

#[test]
fn request_body_rejects_wrong_member_types() {
    for invalid in [json!([]), json!(false), json!("fixture-pool-1")] {
        assert!(serde_json::from_value::<IpPoolCreate>(invalid).is_err());
    }
    for field in REQUIRED_CREATE_FIELDS.into_iter().chain(["is_default"]) {
        let mut body = create_body();
        body[field] = json!(null);
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "null {field}"
        );
    }
    for (field, invalid) in [
        ("name", json!(42)),
        ("subnet_cidr", json!(42)),
        ("range_start", json!(42)),
        ("range_end", json!(false)),
        (
            "bindings",
            json!({"node_id": NODE_ID, "interface": "fixture0"}),
        ),
        ("is_default", json!("true")),
    ] {
        let mut body = create_body();
        body[field] = invalid;
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "wrong type for {field}"
        );
    }
}

#[test]
fn request_body_validates_pool_name() {
    for name in [
        "".into(),
        "1pool".into(),
        "Pool".into(),
        "pool_a".into(),
        "a".repeat(64),
    ] {
        let mut body = create_body();
        body["name"] = json!(name);
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "accepted invalid name {name:?}"
        );
    }
    for name in ["a".into(), "a".repeat(63)] {
        let mut body = create_body();
        body["name"] = json!(name);
        assert!(serde_json::from_value::<IpPoolCreate>(body).is_ok());
    }
}

#[test]
fn request_body_validates_ipv4_cidr_and_range_addresses() {
    for cidr in [
        "192.0.2.0",
        "192.0.2.256/24",
        "2001:db8::/24",
        "192.0.2.0/33",
        "192.0.2.0/-1",
    ] {
        let mut body = create_body();
        body["subnet_cidr"] = json!(cidr);
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "accepted invalid CIDR {cidr:?}"
        );
    }
    for field in ["range_start", "range_end"] {
        let mut body = create_body();
        body[field] = json!("192.0.2.256");
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "accepted invalid IPv4 address for {field}"
        );
    }
    for (cidr, range_end) in [("0.0.0.0/0", "192.0.2.19"), ("192.0.2.10/32", "192.0.2.10")] {
        let mut body = create_body();
        body["subnet_cidr"] = json!(cidr);
        body["range_end"] = json!(range_end);
        assert!(serde_json::from_value::<IpPoolCreate>(body).is_ok());
    }
}

#[test]
fn request_body_requires_valid_serving_bindings() {
    for bindings in [
        json!([]),
        json!([{"interface": "fixture0"}]),
        json!([{"node_id": NODE_ID}]),
        json!([{"node_id": "not-a-uuid", "interface": "fixture0"}]),
        json!([{"node_id": NODE_ID, "interface": " \t "}]),
        json!([{"node_id": NODE_ID, "interface": 42}]),
    ] {
        let mut body = create_body();
        body["bindings"] = bindings.clone();
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "accepted invalid bindings {bindings}"
        );
    }
}

#[test]
fn request_fixture_rejects_unknown_and_response_only_members() {
    for (field, value) in [
        ("unexpected", json!(true)),
        ("id", json!(POOL_ID)),
        ("created_at", json!("2026-12-19T08:22:00Z")),
        ("etag", json!("\"pool-v1\"")),
    ] {
        let mut body = create_body();
        body[field] = value;
        assert!(
            serde_json::from_value::<IpPoolCreate>(body).is_err(),
            "accepted undeclared request field {field}"
        );
    }
}

#[test]
fn created_response_matches_contract() {
    let mut body = create_body();
    body["id"] = json!(POOL_ID);
    body["nodes"] = json!([{"id": NODE_ID, "name": "fixture-node"}]);
    body["in_use"] = json!(0);
    body["size"] = json!(10);
    body["created_at"] = json!("2026-12-19T08:22:00Z");
    body["etag"] = json!("\"pool-v1\"");

    let pool: AdminIpPool = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({
        "Location": format!("{COLLECTION}/{POOL_ID}"),
        "ETag": "\"pool-v1\""
    });
    let decoded_headers: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();

    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(serde_json::to_value(&pool).unwrap(), body);
    assert_eq!(
        decoded_headers.location.as_deref(),
        Some("/api/v1/admin/ip-pools/00000000-0000-7000-8000-000000000002")
    );
    assert_eq!(decoded_headers.etag, pool.etag);
    assert_eq!(serde_json::to_value(decoded_headers).unwrap(), headers);

    for field in REQUIRED_CREATE_FIELDS
        .into_iter()
        .chain(["id", "is_default", "nodes"])
    {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<AdminIpPool>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["in_use", "size", "created_at", "etag"] {
        body.as_object_mut().unwrap().remove(field);
    }
    let minimal_pool: AdminIpPool = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(minimal_pool).unwrap(), body);
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_problem_details_include_field_violations() {
    let problem_type = "https://nephos.dev/problems/invalid-argument";
    let mut fixture = Problem::new(
        problem_type,
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    let message = "Expected an IPv4 CIDR with a prefix length of 0 to 32.";
    fixture.violations = Some(vec![Violation {
        field: Some("/subnet_cidr".into()),
        code: ErrorCode::InvalidArgument,
        message: message.into(),
        limit: None,
        requested: None,
        used: None,
    }]);

    assert_problem(
        fixture,
        json!({
            "type": problem_type,
            "title": "Invalid Argument",
            "status": 400,
            "code": "INVALID_ARGUMENT",
            "violations": [{"field": "/subnet_cidr", "code": "INVALID_ARGUMENT", "message": message}]
        }),
    );
}

#[test]
fn other_problem_responses_match_contract() {
    for (status, code, slug, title, code_text, retry_after_s) in [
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
            ErrorCode::RangeOverlap,
            "range-overlap",
            "Range Overlap",
            "RANGE_OVERLAP",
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
        fixture.retry_after_s = retry_after_s;
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status.as_u16(),
            "code": code_text
        });
        if let Some(seconds) = retry_after_s {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
