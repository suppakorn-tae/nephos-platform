//! Verify checkPlacement request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const NODE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

// This viewer-level GET checks placement without reserving capacity.
struct Request {
    method: Method,
    path: Path,
    query: Query,
}

fn uuid<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let value = String::deserialize(d)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups
            .iter()
            .zip([8, 4, 4, 4, 12])
            .all(|(s, n)| s.len() == n && s.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(D::Error::custom("expected UUID"));
    }
    Ok(value)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

fn optional_uuid<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    uuid(d).map(Some)
}

fn positive<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    let value = i64::deserialize(d)?;
    if value < 1 {
        return Err(D::Error::custom("must be positive"));
    }
    Ok(value)
}

fn cpu<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    let value = positive(d)?;
    if value > i64::from(u32::MAX) {
        return Err(D::Error::custom("millivcpu exceeds maximum"));
    }
    Ok(value)
}

fn nonnegative<'de, D: Deserializer<'de>>(d: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(d)?;
    if value < 0 {
        return Err(D::Error::custom("must be nonnegative"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, Serialize)]
struct Path {
    #[serde(deserialize_with = "uuid")]
    project: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct Query {
    #[serde(deserialize_with = "cpu")]
    millivcpu: i64,
    #[serde(deserialize_with = "positive")]
    ram_mib: i64,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    pool_id: Option<String>,
    #[serde(
        default,
        deserialize_with = "nonnegative",
        skip_serializing_if = "Option::is_none"
    )]
    disk_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    ip_pool: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    device: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaResource {
    Millivcpu,
    RamMib,
    DiskGib,
    PublicIp,
    Orbs,
    Sparks,
    Cubes,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaSource {
    Project,
    ClusterDefault,
    None,
}

#[derive(Debug, Deserialize, Serialize)]
struct QuotaLine {
    resource: QuotaResource,
    used: i64,
    #[serde(deserialize_with = "Option::deserialize")]
    cap: Option<i64>,
    source: QuotaSource,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[derive(Debug, Deserialize, Serialize)]
struct NodeFit {
    node: Ref,
    up: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    free_millivcpu: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    free_ram_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "nonnegative",
        skip_serializing_if = "Option::is_none"
    )]
    free_disk_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    pool_id: Option<String>,
    fits: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    reason: Option<Option<String>>,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[derive(Debug, Deserialize, Serialize)]
struct PlacementCheck {
    fits: bool,
    violations: Vec<Violation>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    quota_after: Option<Vec<QuotaLine>>,
    candidate_nodes: Vec<NodeFit>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    chosen_node: Option<Option<Ref>>,
    #[serde(flatten)]
    additional: Map<String, Value>,
}

#[test]
fn request_matches_contract() {
    let query = json!({"millivcpu":2000,"ram_mib":4096,"pool_id":PROJECT,"disk_gib":20,"ip_pool":PROJECT,"device":NODE});
    let request = Request {
        method: Method::GET,
        path: serde_json::from_value(json!({"project":PROJECT})).unwrap(),
        query: serde_json::from_value(query.clone()).unwrap(),
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        format!(
            "/api/v1/projects/{}/placement-candidates",
            request.path.project
        ),
        format!("/api/v1/projects/{PROJECT}/placement-candidates")
    );
    assert_eq!(serde_json::to_value(request.query).unwrap(), query);
}

#[test]
fn optional_query_parameters_can_be_omitted() {
    for query in [
        json!({"millivcpu":1,"ram_mib":1}),
        json!({"millivcpu":4294967295_u64,"ram_mib":1,"disk_gib":0}),
    ] {
        assert_eq!(
            serde_json::to_value(serde_json::from_value::<Query>(query.clone()).unwrap()).unwrap(),
            query
        );
    }
}

#[test]
fn invalid_path_and_query_parameters_are_rejected() {
    for path in [
        json!({}),
        json!({"project":"bad"}),
        json!({"project":null}),
        json!({"project":42}),
    ] {
        assert!(serde_json::from_value::<Path>(path).is_err());
    }
    for query in [
        json!({}),
        json!({"ram_mib":1}),
        json!({"millivcpu":1}),
        json!({"millivcpu":0,"ram_mib":1}),
        json!({"millivcpu":4294967296_u64,"ram_mib":1}),
        json!({"millivcpu":1,"ram_mib":0}),
        json!({"millivcpu":"1","ram_mib":1}),
        json!({"millivcpu":1,"ram_mib":null}),
        json!({"millivcpu":1,"ram_mib":1,"disk_gib":-1}),
        json!({"millivcpu":1,"ram_mib":1,"disk_gib":null}),
        json!({"millivcpu":1,"ram_mib":1,"pool_id":"bad"}),
        json!({"millivcpu":1,"ram_mib":1,"ip_pool":42}),
        json!({"millivcpu":1,"ram_mib":1,"device":null}),
    ] {
        assert!(
            serde_json::from_value::<Query>(query.clone()).is_err(),
            "{query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let body = json!({"fits":false,"violations":[{"code":"NO_CAPACITY","message":"Insufficient capacity"}],"quota_after":[{"resource":"millivcpu","used":2000,"cap":null,"source":"none"}],"candidate_nodes":[{"node":{"id":NODE,"name":"fixture-node"},"up":true,"free_millivcpu":1000,"free_ram_mib":4096,"free_disk_gib":0,"pool_id":PROJECT,"fits":false,"reason":"Too little CPU"}],"chosen_node":null});
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<PlacementCheck>(body.clone()).unwrap())
            .unwrap(),
        body
    );
    let minimal = json!({"fits":true,"violations":[],"candidate_nodes":[]});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<PlacementCheck>(minimal.clone()).unwrap())
            .unwrap(),
        minimal
    );
    for field in ["fits", "violations", "candidate_nodes"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<PlacementCheck>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, value) in [
        ("resource", json!("unknown")),
        ("source", json!("unknown")),
        ("cap", json!("unlimited")),
    ] {
        let mut invalid = body.clone();
        invalid["quota_after"][0][field] = value;
        assert!(
            serde_json::from_value::<PlacementCheck>(invalid).is_err(),
            "invalid {field}"
        );
    }
}

fn assert_problem(fixture: Problem, expected: Value) {
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(encoded, expected);
    assert_eq!(serde_json::from_value::<Problem>(encoded).unwrap(), fixture);
}

#[test]
fn bad_request_includes_violations() {
    let mut problem = Problem::new(
        "https://nephos.dev/problems/invalid-argument",
        "Invalid Argument",
        StatusCode::BAD_REQUEST,
        ErrorCode::InvalidArgument,
    );
    problem.violations = Some(vec![Violation {
        field: Some("/millivcpu".into()),
        code: ErrorCode::InvalidArgument,
        message: "Must be positive.".into(),
        limit: None,
        requested: None,
        used: None,
    }]);
    assert_problem(
        problem,
        json!({"type":"https://nephos.dev/problems/invalid-argument","title":"Invalid Argument","status":400,"code":"INVALID_ARGUMENT","violations":[{"field":"/millivcpu","code":"INVALID_ARGUMENT","message":"Must be positive."}]}),
    );
}

#[test]
fn declared_problem_responses_match_contract() {
    for (status, code, slug, title, text, retry) in [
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
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
            Some(30),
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
        let mut problem = Problem::new(&problem_type, title, status, code);
        problem.retry_after_s = retry;
        let mut expected =
            json!({"type":problem_type,"title":title,"status":status.as_u16(),"code":text});
        if let Some(seconds) = retry {
            expected["retry_after_s"] = json!(seconds);
        }
        assert_problem(problem, expected);
    }
}
