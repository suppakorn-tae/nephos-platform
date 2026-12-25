//! Verify waitOperation request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Value, json};
use std::collections::BTreeMap;

// POST /api/v1/operations/{operation}/wait carries the operation id as a
// required UUID path parameter and an optional timeout_s query parameter. It
// declares no headers and no request body; its role floor is x-min-role: self,
// because scope is resolved from the job: a project job needs current viewer
// access and a cluster job admin access. The wait returns the current operation
// on completion or timeout; a timeout does not cancel the work.
struct WaitOperationRequest {
    method: Method,
    path: String,
    query: WaitOperationQuery,
    body: Option<()>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The operation path parameter is a string in uuid format
// (components/parameters/OperationId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct OperationId(String);

impl Serialize for OperationId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for OperationId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("operation must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

// The contract's synthetic example for the operation parameter.
const OPERATION_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// The typed mirror of the path template: {"operation": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct WaitOperationPath {
    operation: OperationId,
}

// The timeout_s query parameter is an integer with minimum 1, maximum 60 and
// default 30, so the mirror rejects non-integers and out-of-range values.
const TIMEOUT_S_DEFAULT: i64 = 30;
const TIMEOUT_S_MIN: i64 = 1;
const TIMEOUT_S_MAX: i64 = 60;

#[derive(Debug, PartialEq)]
struct TimeoutSeconds(i64);

impl Serialize for TimeoutSeconds {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_i64(self.0)
    }
}

impl<'de> Deserialize<'de> for TimeoutSeconds {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = i64::deserialize(deserializer)?;
        if !(TIMEOUT_S_MIN..=TIMEOUT_S_MAX).contains(&value) {
            return Err(D::Error::custom("timeout_s must be within 1..=60"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the query parameters: {"timeout_s": <integer>}. The
// parameter is optional; when absent the server applies its default of 30.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct WaitOperationQuery {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    timeout_s: Option<TimeoutSeconds>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum OperationStepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

// Actor: name and kind are required; id is an optional nullable UUID string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Actor {
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    name: String,
    kind: ActorKind,
}

// The inline target object names the resource the operation acts on: type and
// id are required; name is an optional non-nullable string, so an explicit
// null is rejected.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    target_type: String,
    id: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
}

// OperationStep: seq, name and state are required. started_at, finished_at
// and error are nullable optionals.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationStep {
    seq: i64,
    name: String,
    state: OperationStepState,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

// Operation: a long-running operation (job + job_step). id, kind, state,
// target, steps, created_by and created_at are required. project_id,
// progress_pct, error, result, started_at and finished_at are nullable
// optionals; result is a free-form object with arbitrary properties and error
// nests the RFC 9457 Problem that stopped a failed operation.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Operation {
    id: String,
    kind: String,
    state: OperationState,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    target: OperationTarget,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress_pct: Option<f64>,
    steps: Vec<OperationStep>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<Problem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<BTreeMap<String, Value>>,
    created_by: Actor,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
}

// The completed operation a successful wait returns: state succeeded with a
// result and no error.
fn completed_operation() -> Operation {
    Operation {
        id: OPERATION_EXAMPLE.into(),
        kind: "orb.create".into(),
        state: OperationState::Succeeded,
        project_id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into()),
        target: OperationTarget {
            target_type: "orb".into(),
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            name: Some("synthetic-orb".into()),
        },
        progress_pct: Some(100.0),
        steps: vec![OperationStep {
            seq: 1,
            name: "Provision base volume".into(),
            state: OperationStepState::Done,
            started_at: Some("2026-12-19T08:22:05Z".into()),
            finished_at: Some("2026-12-19T08:22:40Z".into()),
            error: None,
        }],
        error: None,
        result: Some(BTreeMap::from([(
            "orb_id".to_string(),
            json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09"),
        )])),
        created_by: Actor {
            id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into()),
            name: "synthetic-user".into(),
            kind: ActorKind::Account,
        },
        created_at: "2026-12-19T08:22:00Z".into(),
        started_at: Some("2026-12-19T08:22:05Z".into()),
        finished_at: Some("2026-12-19T08:23:40Z".into()),
    }
}

#[test]
fn wait_operation_request_matches_contract() {
    let path_params = WaitOperationPath {
        operation: OperationId(OPERATION_EXAMPLE.into()),
    };
    let request = WaitOperationRequest {
        method: Method::POST,
        path: format!("/api/v1/operations/{OPERATION_EXAMPLE}/wait"),
        query: WaitOperationQuery {
            timeout_s: Some(TimeoutSeconds(TIMEOUT_S_DEFAULT)),
        },
        body: None,
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        "/api/v1/operations/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/wait"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed operation parameter under the
    // /api/v1 prefix and the /wait suffix.
    assert!(request.path.starts_with("/api/v1/operations/"));
    assert!(request.path.contains(&path_params.operation.0));
    assert!(request.path.ends_with("/wait"));
    // waitOperation declares no header parameters, so the request carries no
    // header fixture; only the session and token security schemes apply.
    let query = serde_json::to_value(&request.query).unwrap();
    assert_eq!(query, json!({"timeout_s": TIMEOUT_S_DEFAULT}));
    assert_eq!(
        serde_json::from_value::<WaitOperationQuery>(query).unwrap(),
        request.query
    );
}

#[test]
fn wait_operation_path_parameter_matches_contract() {
    let path_params = WaitOperationPath {
        operation: OperationId(OPERATION_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"operation": OPERATION_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<WaitOperationPath>(encoded.clone()).unwrap(),
        path_params
    );
    // operation is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("operation");
    assert!(serde_json::from_value::<WaitOperationPath>(missing).is_err());
    // Only a UUID string is a valid operation id; wrong types and malformed ids fail.
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["operation"] = invalid.clone();
        assert!(
            serde_json::from_value::<WaitOperationPath>(value).is_err(),
            "invalid operation {invalid}"
        );
    }
    assert!(serde_json::from_value::<WaitOperationPath>(json!(null)).is_err());
}

#[test]
fn wait_operation_query_parameter_matches_contract() {
    // timeout_s is an optional query parameter; an empty query is valid and the
    // server applies its default of 30.
    assert_eq!(
        serde_json::from_value::<WaitOperationQuery>(json!({})).unwrap(),
        WaitOperationQuery::default()
    );
    assert_eq!(
        serde_json::to_value(WaitOperationQuery::default()).unwrap(),
        json!({})
    );
    // The contract default sits inside the declared 1..=60 range.
    assert!((TIMEOUT_S_MIN..=TIMEOUT_S_MAX).contains(&TIMEOUT_S_DEFAULT));
    for timeout in [TIMEOUT_S_MIN, TIMEOUT_S_DEFAULT, TIMEOUT_S_MAX] {
        let query = WaitOperationQuery {
            timeout_s: Some(TimeoutSeconds(timeout)),
        };
        let encoded = serde_json::to_value(&query).unwrap();
        assert_eq!(encoded, json!({"timeout_s": timeout}));
        assert_eq!(
            serde_json::from_value::<WaitOperationQuery>(encoded).unwrap(),
            query
        );
    }
    // Only an integer within 1..=60 is valid; wrong types, the schema bounds and
    // explicit null all fail.
    for invalid in [
        json!("30"),
        json!(true),
        json!([]),
        json!({}),
        json!(null),
        json!(0),
        json!(-1),
        json!(61),
        json!(60.5),
    ] {
        assert!(
            serde_json::from_value::<WaitOperationQuery>(json!({"timeout_s": invalid})).is_err(),
            "invalid timeout_s {invalid}"
        );
    }
}

#[test]
fn wait_operation_success_response_matches_contract() {
    // A successful wait returns the current operation with status 200; a
    // timeout returns the still-running operation instead of cancelling it.
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = completed_operation();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "kind": "orb.create",
            "state": "succeeded",
            "project_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
            "target": {
                "type": "orb",
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "name": "synthetic-orb"
            },
            "progress_pct": 100.0,
            "steps": [
                {
                    "seq": 1,
                    "name": "Provision base volume",
                    "state": "done",
                    "started_at": "2026-12-19T08:22:05Z",
                    "finished_at": "2026-12-19T08:22:40Z"
                }
            ],
            "result": {"orb_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09"},
            "created_by": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a",
                "name": "synthetic-user",
                "kind": "account"
            },
            "created_at": "2026-12-19T08:22:00Z",
            "started_at": "2026-12-19T08:22:05Z",
            "finished_at": "2026-12-19T08:23:40Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<Operation>(encoded.clone()).unwrap(),
        fixture
    );

    // Required fields: id, kind, state, target, steps, created_by, created_at.
    for field in [
        "id",
        "kind",
        "state",
        "target",
        "steps",
        "created_by",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(missing).is_err(),
            "missing {field}"
        );
    }
    // target requires type and id; step items require seq, name and state;
    // created_by requires name and kind.
    for field in ["type", "id"] {
        let mut missing = encoded.clone();
        missing["target"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(missing).is_err(),
            "missing target.{field}"
        );
    }
    for field in ["seq", "name", "state"] {
        let mut missing = encoded.clone();
        missing["steps"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(missing).is_err(),
            "missing steps[0].{field}"
        );
    }
    for field in ["name", "kind"] {
        let mut missing = encoded.clone();
        missing["created_by"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(missing).is_err(),
            "missing created_by.{field}"
        );
    }

    // A timed-out wait returns the current operation while it is still running:
    // state running, no finished_at, no result.
    let timed_out = Operation {
        state: OperationState::Running,
        progress_pct: Some(45.0),
        steps: vec![OperationStep {
            seq: 1,
            name: "Provision base volume".into(),
            state: OperationStepState::Running,
            started_at: Some("2026-12-19T08:22:05Z".into()),
            finished_at: None,
            error: None,
        }],
        result: None,
        finished_at: None,
        ..completed_operation()
    };
    let timed_out_encoded = serde_json::to_value(&timed_out).unwrap();
    assert_eq!(timed_out_encoded["state"], json!("running"));
    assert!(timed_out_encoded.get("finished_at").is_none());
    assert!(timed_out_encoded.get("result").is_none());
    assert_eq!(
        serde_json::from_value::<Operation>(timed_out_encoded).unwrap(),
        timed_out
    );

    // Contract-nullable fields accept null and decode to None.
    let mut nullable = encoded.clone();
    nullable["project_id"] = json!(null);
    nullable["progress_pct"] = json!(null);
    nullable["error"] = json!(null);
    nullable["result"] = json!(null);
    nullable["started_at"] = json!(null);
    nullable["finished_at"] = json!(null);
    let decoded = serde_json::from_value::<Operation>(nullable).unwrap();
    assert_eq!(decoded.project_id, None);
    assert_eq!(decoded.progress_pct, None);
    assert_eq!(decoded.error, None);
    assert_eq!(decoded.result, None);
    assert_eq!(decoded.started_at, None);
    assert_eq!(decoded.finished_at, None);
    // The nested step and actor nullables accept null too.
    let mut nullable_nested = encoded.clone();
    nullable_nested["steps"][0]["started_at"] = json!(null);
    nullable_nested["steps"][0]["finished_at"] = json!(null);
    nullable_nested["steps"][0]["error"] = json!(null);
    nullable_nested["created_by"]["id"] = json!(null);
    let decoded = serde_json::from_value::<Operation>(nullable_nested).unwrap();
    assert_eq!(decoded.steps[0].started_at, None);
    assert_eq!(decoded.steps[0].finished_at, None);
    assert_eq!(decoded.steps[0].error, None);
    assert_eq!(decoded.created_by.id, None);
    // target.name is a non-nullable optional: an explicit null is rejected.
    let mut null_name = encoded.clone();
    null_name["target"]["name"] = json!(null);
    assert!(serde_json::from_value::<Operation>(null_name).is_err());

    // error is a nullable Problem: a failed operation carries the problem that
    // stopped it. Derive a failed variant to prove the nesting round-trips.
    let failure = Problem::new(
        "https://nephos.dev/problems/internal",
        "Internal",
        StatusCode::INTERNAL_SERVER_ERROR,
        ErrorCode::Internal,
    );
    let mut failed = encoded.clone();
    failed["state"] = json!("failed");
    failed["error"] = json!({
        "type": "https://nephos.dev/problems/internal",
        "title": "Internal",
        "status": 500,
        "code": "INTERNAL"
    });
    let decoded = serde_json::from_value::<Operation>(failed).unwrap();
    assert_eq!(decoded.state, OperationState::Failed);
    assert_eq!(decoded.error, Some(failure));

    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("state", json!("pending")),
        ("project_id", json!(42)),
        ("target", json!("orb")),
        ("progress_pct", json!("50")),
        ("steps", json!("step")),
        ("error", json!(42)),
        ("result", json!("live")),
        ("created_by", json!(42)),
        ("created_at", json!(42)),
        ("started_at", json!(42)),
        ("finished_at", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [("type", json!(42)), ("name", json!(42))] {
        let mut value = encoded.clone();
        value["target"][field] = invalid;
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "invalid target.{field}"
        );
    }
    for (field, invalid) in [("seq", json!("1")), ("state", json!("queued"))] {
        let mut value = encoded.clone();
        value["steps"][0][field] = invalid;
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "invalid steps[0].{field}"
        );
    }
    let mut value = encoded.clone();
    value["created_by"]["kind"] = json!("admin");
    assert!(serde_json::from_value::<Operation>(value).is_err());

    // The response carries exactly the declared Operation properties.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        [
            "created_at",
            "created_by",
            "finished_at",
            "id",
            "kind",
            "progress_pct",
            "project_id",
            "result",
            "started_at",
            "state",
            "steps",
            "target"
        ]
    );

    // Declared response statuses: 200, 400, 401, 403, 404, 429. waitOperation
    // is a plain long-poll shape with a 200 Operation body, not a streaming
    // response, and declares no 304.
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
}

#[test]
fn wait_operation_problem_responses_match_contract() {
    // Problem fixtures for the errors waitOperation declares: 401, 403, 404
    // and 429. 400 and the default ServerError are declared too but share the
    // shared Problem shapes covered elsewhere.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the caller lacks the access the job's scope requires — current
    // viewer access for a project job, admin access for a cluster job.
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: the operation does not exist or lies outside the caller's scope, so
    // ids don't leak.
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    // 429: RATE_LIMITED with a retry hint (Retry-After header).
    let mut rate_limited = Problem::new(
        "https://nephos.dev/problems/rate-limited",
        "Rate Limited",
        StatusCode::TOO_MANY_REQUESTS,
        ErrorCode::RateLimited,
    );
    rate_limited.retry_after_s = Some(30);

    for (fixture, expected) in [
        (
            unauthorized,
            json!({
                "type": "https://nephos.dev/problems/unauthenticated",
                "title": "Unauthenticated",
                "status": 401,
                "code": "UNAUTHENTICATED"
            }),
        ),
        (
            forbidden,
            json!({
                "type": "https://nephos.dev/problems/permission-denied",
                "title": "Permission Denied",
                "status": 403,
                "code": "PERMISSION_DENIED"
            }),
        ),
        (
            not_found,
            json!({
                "type": "https://nephos.dev/problems/not-found",
                "title": "Not Found",
                "status": 404,
                "code": "NOT_FOUND"
            }),
        ),
        (
            rate_limited,
            json!({
                "type": "https://nephos.dev/problems/rate-limited",
                "title": "Rate Limited",
                "status": 429,
                "code": "RATE_LIMITED",
                "retry_after_s": 30
            }),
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
        for (field, invalid) in [
            ("type", json!(42)),
            ("title", json!(false)),
            ("status", json!("404")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }

    // retry_after_s is optional but must be an integer when present.
    let invalid_retry_after = json!({
        "type": "https://nephos.dev/problems/rate-limited",
        "title": "Rate Limited",
        "status": 429,
        "code": "RATE_LIMITED",
        "retry_after_s": "30"
    });
    assert!(serde_json::from_value::<Problem>(invalid_retry_after).is_err());
}
