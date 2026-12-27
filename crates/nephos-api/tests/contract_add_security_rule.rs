//! Verify addSecurityRule request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const PROJECT: &str = "00000000-0000-7000-8000-000000000001";
const GROUP: &str = "00000000-0000-7000-8000-000000000002";
const VPC: &str = "00000000-0000-7000-8000-000000000003";
const RULE: &str = "00000000-0000-7000-8000-000000000004";
const PEER: &str = "00000000-0000-7000-8000-000000000005";

// POST requires member access; both headers are optional.
struct AddRuleRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    headers: RequestHeaders,
    body: RuleCreate,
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

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn optional_uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    uuid(deserializer).map(Some)
}

fn key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn port<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("port must be at least 1"));
    }
    Ok(value)
}

fn optional_port<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u16>, D::Error> {
    port(deserializer).map(Some)
}

fn nullable_port<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Option<u16>>, D::Error> {
    #[derive(Deserialize)]
    struct Port(#[serde(deserialize_with = "port")] u16);
    Option::<Port>::deserialize(deserializer).map(|value| Some(value.map(|p| p.0)))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    project: String,
    #[serde(deserialize_with = "uuid")]
    group: String,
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
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Ingress,
    Egress,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Any,
}

// The exactly-one peer rule is described in prose, not encoded in the schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RuleCreate {
    direction: Direction,
    protocol: Protocol,
    #[serde(
        default,
        deserialize_with = "optional_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_from: Option<u16>,
    #[serde(
        default,
        deserialize_with = "optional_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_to: Option<u16>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    remote_cidr: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    remote_group_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<String>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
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
struct Rule {
    #[serde(deserialize_with = "uuid")]
    id: String,
    direction: Direction,
    protocol: Protocol,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_from: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_to: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    remote_cidr: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    remote_group: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityGroup {
    #[serde(deserialize_with = "uuid")]
    id: String,
    vpc: Ref,
    name: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    is_default: bool,
    rules: Vec<Rule>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    used_by: Option<Vec<Ref>>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present",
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
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    location: Option<String>,
    #[serde(
        rename = "ETag",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn request_matches_contract() {
    let path: Path = serde_json::from_value(json!({"project": PROJECT, "group": GROUP})).unwrap();
    let body = json!({"direction":"ingress", "protocol":"tcp", "port_from":443, "port_to":443, "remote_cidr":"192.0.2.0/24", "description":"fixture rule"});
    let request = AddRuleRequest {
        method: Method::POST,
        path: format!(
            "/api/v1/projects/{}/security-groups/{}/rules",
            path.project, path.group
        ),
        content_type: "application/json",
        headers: serde_json::from_value(
            json!({"Idempotency-Key":"fixture-key", "If-Match":"\"group-v1\""}),
        )
        .unwrap(),
        body: serde_json::from_value(body.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/security-groups/{GROUP}/rules")
    );
    assert_eq!(request.content_type, "application/json");
    assert_eq!(
        serde_json::to_value(request.headers).unwrap(),
        json!({"Idempotency-Key":"fixture-key", "If-Match":"\"group-v1\""})
    );
    assert_eq!(serde_json::to_value(request.body).unwrap(), body);
}

#[test]
fn path_parameters_are_required_uuids() {
    for field in ["project", "group"] {
        let mut path = json!({"project": PROJECT, "group": GROUP});
        path.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<Path>(path).is_err());
        for invalid in [json!(null), json!(42), json!("not-a-uuid")] {
            let mut path = json!({"project": PROJECT, "group": GROUP});
            path[field] = invalid;
            assert!(serde_json::from_value::<Path>(path).is_err());
        }
    }
}

#[test]
fn optional_headers_match_constraints() {
    let headers: RequestHeaders = serde_json::from_value(json!({})).unwrap();
    assert_eq!(serde_json::to_value(headers).unwrap(), json!({}));
    for value in ["".to_string(), "é".repeat(255)] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": value})).is_ok()
        );
    }
    for value in [json!(null), json!(42), json!("é".repeat(256))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": value})).is_err()
        );
    }
    for value in [json!(null), json!(42)] {
        assert!(serde_json::from_value::<RequestHeaders>(json!({"If-Match": value})).is_err());
    }
}

#[test]
fn optional_body_members_and_peer_encodings() {
    for body in [
        json!({"direction":"egress", "protocol":"any"}),
        json!({"direction":"ingress", "protocol":"udp", "remote_group_id":PEER}),
        json!({"direction":"egress", "protocol":"icmp", "remote_cidr":"192.0.2.0/24"}),
    ] {
        let decoded: RuleCreate = serde_json::from_value(body.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), body);
    }
    // Additional properties are allowed; the peer exclusivity is prose only.
    let body = json!({"direction":"ingress", "protocol":"tcp", "remote_cidr":"text", "remote_group_id":PEER, "action":"allow"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<RuleCreate>(body.clone()).unwrap()).unwrap(),
        body
    );
}

#[test]
fn invalid_body_members_are_rejected() {
    for body in [
        json!({}),
        json!(null),
        json!([]),
        json!({"direction":"ingress"}),
        json!({"protocol":"tcp"}),
        json!({"direction":null,"protocol":"tcp"}),
        json!({"direction":"ingress","protocol":42}),
        json!({"direction":"sideways","protocol":"tcp"}),
        json!({"direction":"ingress","protocol":"sctp"}),
        json!({"direction":"ingress","protocol":"tcp","port_from":0}),
        json!({"direction":"ingress","protocol":"tcp","port_to":65536}),
        json!({"direction":"ingress","protocol":"tcp","port_from":"443"}),
        json!({"direction":"ingress","protocol":"tcp","port_to":null}),
        json!({"direction":"ingress","protocol":"tcp","remote_cidr":false}),
        json!({"direction":"ingress","protocol":"tcp","remote_group_id":"bad"}),
        json!({"direction":"ingress","protocol":"tcp","description":null}),
    ] {
        assert!(
            serde_json::from_value::<RuleCreate>(body.clone()).is_err(),
            "{body}"
        );
    }
    for port in [1, 65535] {
        assert!(
            serde_json::from_value::<RuleCreate>(
                json!({"direction":"ingress","protocol":"tcp","port_from":port,"port_to":port})
            )
            .is_ok()
        );
    }
}

#[test]
fn created_response_matches_contract() {
    let body = json!({"id":GROUP,"vpc":{"id":VPC,"name":"fixture-vpc"},"name":"fixture-group","description":null,"is_default":false,"rules":[{"id":RULE,"direction":"ingress","protocol":"tcp","port_from":443,"port_to":443,"remote_cidr":"192.0.2.0/24","remote_group":null,"description":"fixture rule"}],"used_by":[],"created_at":"2026-12-19T08:22:00Z","etag":"\"group-v2\""});
    let group: SecurityGroup = serde_json::from_value(body.clone()).unwrap();
    let headers = json!({"Location":format!("/api/v1/projects/{PROJECT}/security-groups/{GROUP}/rules/{RULE}"),"ETag":"\"group-v2\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    assert_eq!(decoded.etag, group.etag);
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert_eq!(serde_json::to_value(group).unwrap(), body);
    for field in ["id", "vpc", "name", "is_default", "rules", "created_at"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_err(),
            "missing {field}"
        );
    }
    for field in ["id", "direction", "protocol"] {
        let mut missing = body.clone();
        missing["rules"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(missing).is_err(),
            "missing rule {field}"
        );
    }
    let minimal = json!({"id":GROUP,"vpc":{"id":VPC,"name":"fixture-vpc"},"name":"fixture-group","is_default":false,"rules":[{"id":RULE,"direction":"egress","protocol":"any"}],"created_at":"2026-12-19T08:22:00Z"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<SecurityGroup>(minimal.clone()).unwrap())
            .unwrap(),
        minimal
    );
    assert!(serde_json::from_value::<CreatedHeaders>(json!({})).is_ok());
    let mut nullable = minimal;
    nullable["rules"][0]["port_from"] = json!(null);
    nullable["rules"][0]["remote_group"] = json!({"id":PEER,"name":"fixture-peer"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<SecurityGroup>(nullable.clone()).unwrap())
            .unwrap(),
        nullable
    );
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
        field: Some("/port_from".into()),
        code: ErrorCode::InvalidArgument,
        message: "Port must be between 1 and 65535.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        fixture,
        json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT","violations":[{"field":"/port_from","code":"INVALID_ARGUMENT","message":"Port must be between 1 and 65535."}]}),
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
            StatusCode::PRECONDITION_FAILED,
            ErrorCode::PreconditionFailed,
            "precondition-failed",
            "Precondition Failed",
            "PRECONDITION_FAILED",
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
        fixture.retry_after_s = retry;
        let mut expected =
            json!({"type":problem_type,"title":title,"status":status.as_u16(),"code":code_text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(fixture, expected);
    }
}
