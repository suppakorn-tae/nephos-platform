//! Verify cancelOperation request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// POST /api/v1/operations/{operation}/cancel cancels a queued operation. It
// carries the operation id as a required UUID path parameter
// (components/parameters/OperationId). The contract declares no operation-level
// headers and no request body; authentication comes from the global session
// (nephos_session cookie) or token (bearer) security schemes, and the session
// scheme also needs X-CSRF-Token on this unsafe method. The role floor is member
// (x-min-role: member) and it is a write (x-write: true). Only a queued job with
// zero attempts before its first claim is cancelled atomically; an already claimed
// or terminal job returns 409 CONFLICT.
struct CancelOperationRequest {
    method: Method,
    path: String,
    headers: CancelOperationHeaders,
    body: Option<()>,
}

// The contract declares no headers for cancelOperation (unlike deleteProject's
// If-Match or addMember's Idempotency-Key), so the mirror stays empty.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CancelOperationHeaders {}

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

// The typed mirror of the path template: {"operation": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CancelOperationPath {
    operation: OperationId,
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

// An optional member that is not nullable: omitting it is fine, an explicit
// null is rejected.
fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The contract's synthetic example for the operation parameter.
const OPERATION_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// Operation.state: the lifecycle of a long-running job.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

// OperationStep.state: the lifecycle of one step within an operation.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum OperationStepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

// Actor.kind: the kind of principal that created the operation.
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

// Operation.target: the resource the operation acts on. type and id are
// required; name is an optional non-nullable string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    resource_type: String,
    id: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
}

// OperationStep: one step of an operation. seq, name and state are required;
// started_at, finished_at and error are optional nullable members. The
// contract's minimum: 1 on seq is server-side validation the serde mirror
// cannot enforce.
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

// Operation: a long-running job (job + job_step). id, kind, state, target,
// steps, created_by and created_at are required. project_id, progress_pct,
// error, result, started_at and finished_at are optional nullable members, so
// the mirror accepts an explicit null for each of them. The 0..=100 bounds on
// progress_pct are server-side validation the serde mirror cannot enforce.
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
    result: Option<BTreeMap<String, serde_json::Value>>,
    created_by: Actor,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
}

// The synthetic operation a successful cancel returns: a queued job with zero
// attempts cancelled before its first claim, so it never started and carries no
// result. Every value is synthetic.
fn cancelled_operation() -> Operation {
    Operation {
        id: OPERATION_EXAMPLE.into(),
        kind: "orb.create".into(),
        state: OperationState::Cancelled,
        project_id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into()),
        target: OperationTarget {
            resource_type: "orb".into(),
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            name: Some("synthetic-orb".into()),
        },
        progress_pct: None,
        steps: vec![OperationStep {
            seq: 1,
            name: "Provision synthetic orb".into(),
            state: OperationStepState::Skipped,
            started_at: None,
            finished_at: None,
            error: None,
        }],
        error: None,
        result: None,
        created_by: Actor {
            id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10".into()),
            name: "synthetic-user".into(),
            kind: ActorKind::Account,
        },
        created_at: "2026-12-19T08:22:00Z".into(),
        started_at: None,
        finished_at: Some("2026-12-19T08:25:00Z".into()),
    }
}

#[test]
fn cancel_operation_request_matches_contract() {
    let path_params = CancelOperationPath {
        operation: OperationId(OPERATION_EXAMPLE.into()),
    };
    let request = CancelOperationRequest {
        method: Method::POST,
        path: format!("/api/v1/operations/{OPERATION_EXAMPLE}/cancel"),
        headers: CancelOperationHeaders {},
        body: None,
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        "/api/v1/operations/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/cancel"
    );
    // The operation has no request body.
    assert!(request.body.is_none());
    // The rendered path carries the typed operation parameter under the
    // /api/v1 prefix and ends with the /cancel suffix.
    assert!(
        request
            .path
            .starts_with(&format!("/api/v1/operations/{}", path_params.operation.0))
    );
    assert!(request.path.ends_with("/cancel"));

    // The contract declares no headers, so the header mirror is an empty object.
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({}));
    assert_eq!(
        serde_json::from_value::<CancelOperationHeaders>(headers).unwrap(),
        request.headers
    );
}

#[test]
fn cancel_operation_path_parameter_matches_contract() {
    let path_params = CancelOperationPath {
        operation: OperationId(OPERATION_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"operation": OPERATION_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<CancelOperationPath>(encoded.clone()).unwrap(),
        path_params
    );
    // operation is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("operation");
    assert!(serde_json::from_value::<CancelOperationPath>(missing).is_err());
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
            serde_json::from_value::<CancelOperationPath>(value).is_err(),
            "invalid operation {invalid}"
        );
    }
    assert!(serde_json::from_value::<CancelOperationPath>(json!(null)).is_err());
}

#[test]
fn cancel_operation_success_response_matches_contract() {
    // 200 OK returns the cancelled Operation as a JSON body.
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = cancelled_operation();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "id": OPERATION_EXAMPLE,
            "kind": "orb.create",
            "state": "cancelled",
            "project_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
            "target": {
                "type": "orb",
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "name": "synthetic-orb"
            },
            "steps": [
                {
                    "seq": 1,
                    "name": "Provision synthetic orb",
                    "state": "skipped"
                }
            ],
            "created_by": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10",
                "name": "synthetic-user",
                "kind": "account"
            },
            "created_at": "2026-12-19T08:22:00Z",
            "finished_at": "2026-12-19T08:25:00Z"
        })
    );
    // JSON round-trip: the fixture survives encode/decode unchanged.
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
    // target requires type and id; created_by requires name and kind; each
    // step requires seq, name and state.
    for field in ["type", "id"] {
        let mut value = encoded.clone();
        value["target"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "missing target.{field}"
        );
    }
    for field in ["name", "kind"] {
        let mut value = encoded.clone();
        value["created_by"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "missing created_by.{field}"
        );
    }
    for field in ["seq", "name", "state"] {
        let mut value = encoded.clone();
        value["steps"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "missing steps[0].{field}"
        );
    }

    // Wrong types and out-of-enum values are rejected. "pending" is a step
    // state, not an operation state, and "queued" is an operation state, not a
    // step state, so each is rejected in the wrong position.
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("state", json!(42)),
        ("state", json!("pending")),
        ("target", json!("not-an-object")),
        ("steps", json!("not-an-array")),
        ("steps", json!({})),
        ("created_by", json!([])),
        ("created_at", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Operation>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut value = encoded.clone();
    value["target"]["type"] = json!(42);
    assert!(serde_json::from_value::<Operation>(value).is_err());
    let mut value = encoded.clone();
    value["created_by"]["kind"] = json!("not_a_kind");
    assert!(serde_json::from_value::<Operation>(value).is_err());
    let mut value = encoded.clone();
    value["steps"][0]["seq"] = json!("1");
    assert!(serde_json::from_value::<Operation>(value).is_err());
    let mut value = encoded.clone();
    value["steps"][0]["state"] = json!("queued");
    assert!(serde_json::from_value::<Operation>(value).is_err());

    // project_id, progress_pct, error, result, started_at and finished_at are
    // nullable; an explicit null for each deserializes to the absent case. The
    // step timestamps and error, and the actor id, are nullable as well.
    let mut nullable = encoded.clone();
    nullable["project_id"] = json!(null);
    nullable["progress_pct"] = json!(null);
    nullable["error"] = json!(null);
    nullable["result"] = json!(null);
    nullable["started_at"] = json!(null);
    nullable["finished_at"] = json!(null);
    nullable["steps"][0]["started_at"] = json!(null);
    nullable["steps"][0]["finished_at"] = json!(null);
    nullable["steps"][0]["error"] = json!(null);
    nullable["created_by"]["id"] = json!(null);
    assert!(serde_json::from_value::<Operation>(nullable).is_ok());
    // target.name is an optional non-nullable member: an explicit null fails.
    let mut null_name = encoded.clone();
    null_name["target"]["name"] = json!(null);
    assert!(serde_json::from_value::<Operation>(null_name).is_err());

    // progress_pct is a number when present (the 0..=100 bounds are server
    // side); a non-number is rejected.
    let mut progress = encoded.clone();
    progress["progress_pct"] = json!(42.5);
    assert_eq!(
        serde_json::from_value::<Operation>(progress)
            .unwrap()
            .progress_pct,
        Some(42.5)
    );
    let mut bad_progress = encoded.clone();
    bad_progress["progress_pct"] = json!("not-a-number");
    assert!(serde_json::from_value::<Operation>(bad_progress).is_err());

    // steps is required but may be empty.
    let mut no_steps = encoded.clone();
    no_steps["steps"] = json!([]);
    assert!(serde_json::from_value::<Operation>(no_steps).is_ok());

    // error carries a Problem when the operation failed and result is a
    // free-form object; both deserialize when present, and a non-object,
    // non-null error is rejected.
    let mut failed = encoded.clone();
    failed["error"] = json!({
        "type": "https://nephos.dev/problems/internal",
        "title": "Internal",
        "status": 500,
        "code": "INTERNAL"
    });
    assert!(serde_json::from_value::<Operation>(failed).is_ok());
    let mut bad_error = encoded.clone();
    bad_error["error"] = json!("not-a-problem");
    assert!(serde_json::from_value::<Operation>(bad_error).is_err());
    let mut with_result = encoded.clone();
    with_result["result"] = json!({"resize_mode": "live"});
    assert!(serde_json::from_value::<Operation>(with_result).is_ok());
}

#[test]
fn cancel_operation_problem_responses_match_contract() {
    // Without a valid session the cancel is unauthorized; a caller below the
    // member role floor (the contract also allows CSRF_MISMATCH on this write)
    // is forbidden; an operation that does not exist or is outside the caller's
    // scope is not found; the operation was already claimed or is terminal; the
    // operation is rate limited.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some(
        "The operation was already claimed or is in a terminal state and cannot be cancelled."
            .into(),
    );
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
            conflict,
            json!({
                "type": "https://nephos.dev/problems/conflict",
                "title": "Conflict",
                "status": 409,
                "code": "CONFLICT",
                "detail": "The operation was already claimed or is in a terminal state and cannot be cancelled."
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
