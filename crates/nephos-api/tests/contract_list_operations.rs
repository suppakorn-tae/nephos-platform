//! Verify listOperations request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /api/v1/projects/{project}/operations carries the project id as a
// required UUID path parameter. The declared query parameters (page_size,
// page_token, order_by, state and target) carry no required marker, so the
// typed mirror keeps all five optional. The operation requires the viewer
// role (x-min-role: viewer) and is read-only (x-write: false).
struct ListOperationsRequest {
    method: Method,
    path: String,
    query: ListOperationsQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds; the fixture
// values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListOperationsQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    // The declared state filter is a plain string; the contract declares no
    // enum and no kind filter for listOperations.
    #[serde(skip_serializing_if = "Option::is_none")]
    state: Option<String>,
    // The target filter is a UUID string (format: uuid).
    #[serde(skip_serializing_if = "Option::is_none")]
    target: Option<Uuid>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
// Both the project path parameter and the target query filter are UUID
// strings, so the mirror rejects any other text.
fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

#[derive(Debug, PartialEq)]
struct Uuid(String);

impl Serialize for Uuid {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for Uuid {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("value must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"project": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ListOperationsPath {
    project: Uuid,
}

// The contract's synthetic examples for the UUID parameters.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const TARGET_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b17";

// order_by must match the declared pattern ^[a-z_]+( (asc|desc))?$: a
// lowercase field name with an optional direction suffix.
fn is_order_by(value: &str) -> bool {
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value, None),
    };
    let field_ok = !field.is_empty() && field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_');
    let direction_ok = match direction {
        None => true,
        Some("asc") | Some("desc") => true,
        Some(_) => false,
    };
    field_ok && direction_ok
}

// The operation state enum declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

// The step state enum declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum StepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

// The actor kind enum declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

// Actor: name and kind are required; id is a nullable UUID.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Actor {
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    name: String,
    kind: ActorKind,
}

// OperationTarget: type and id are required; name is an optional
// non-nullable string, so an explicit null is rejected.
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

// OperationStep: seq, name and state are required; started_at, finished_at
// and error are nullable optionals.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationStep {
    seq: i64,
    name: String,
    state: StepState,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

// Operation: id, kind, state, target, steps, created_by and created_at are
// required. project_id, progress_pct, error (a oneOf of Problem or null),
// result, started_at and finished_at are nullable optionals. The schema
// carries no credential material.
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
    result: Option<serde_json::Map<String, serde_json::Value>>,
    created_by: Actor,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
}

// OperationList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationList {
    items: Vec<Operation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn operation_fixture() -> Operation {
    Operation {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        kind: "orb.create".into(),
        state: OperationState::Succeeded,
        project_id: Some(PROJECT_EXAMPLE.into()),
        target: OperationTarget {
            target_type: "orb".into(),
            id: TARGET_EXAMPLE.into(),
            name: Some("synthetic-orb".into()),
        },
        progress_pct: Some(100.0),
        steps: vec![
            OperationStep {
                seq: 1,
                name: "Reserve capacity".into(),
                state: StepState::Done,
                started_at: Some("2026-12-19T08:22:00Z".into()),
                finished_at: Some("2026-12-19T08:22:05Z".into()),
                error: None,
            },
            OperationStep {
                seq: 2,
                name: "Linked clone of Ubuntu 24.04".into(),
                state: StepState::Done,
                started_at: Some("2026-12-19T08:22:05Z".into()),
                finished_at: Some("2026-12-19T08:23:00Z".into()),
                error: None,
            },
        ],
        error: None,
        result: None,
        created_by: Actor {
            id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into()),
            name: "synthetic-admin".into(),
            kind: ActorKind::Account,
        },
        created_at: "2026-12-19T08:22:00Z".into(),
        started_at: Some("2026-12-19T08:22:00Z".into()),
        finished_at: Some("2026-12-19T08:23:00Z".into()),
    }
}

fn list_fixture() -> OperationList {
    OperationList {
        items: vec![
            operation_fixture(),
            // A second operation exercising the optional-field-absent case.
            Operation {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                kind: "orb.resize".into(),
                state: OperationState::Running,
                project_id: None,
                target: OperationTarget {
                    target_type: "orb".into(),
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b18".into(),
                    name: None,
                },
                progress_pct: None,
                steps: vec![OperationStep {
                    seq: 1,
                    name: "Stop orb".into(),
                    state: StepState::Running,
                    started_at: Some("2026-12-21T10:00:00Z".into()),
                    finished_at: None,
                    error: None,
                }],
                error: None,
                result: Some(serde_json::from_value(json!({"resize_mode": "live"})).unwrap()),
                created_by: Actor {
                    id: None,
                    name: "Nephos".into(),
                    kind: ActorKind::Strata,
                },
                created_at: "2026-12-21T10:00:00Z".into(),
                started_at: None,
                finished_at: None,
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn list_operations_request_matches_contract() {
    let request = ListOperationsRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/operations"),
        query: ListOperationsQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
            state: Some("running".into()),
            target: Some(Uuid(TARGET_EXAMPLE.into())),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/operations"
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc", "state": "running", "target": TARGET_EXAMPLE})
    );
    assert_eq!(
        serde_json::from_value::<ListOperationsQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListOperationsQuery>(json!({})).unwrap(),
        ListOperationsQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListOperationsQuery>(json!({"state": "queued"})).unwrap(),
        ListOperationsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            state: Some("queued".into()),
            target: None,
        }
    );
    assert_eq!(
        serde_json::from_value::<ListOperationsQuery>(json!({"target": TARGET_EXAMPLE})).unwrap(),
        ListOperationsQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            state: None,
            target: Some(Uuid(TARGET_EXAMPLE.into())),
        }
    );
    // Fixture values stay inside the declared bounds: page_size 1..=500,
    // order_by matching the declared pattern and target a UUID string.
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    assert!(is_order_by(request.query.order_by.as_ref().unwrap()));
    assert!(is_uuid(request.query.target.as_ref().unwrap().0.as_str()));
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
        ("state", json!(42)),
        ("state", json!([])),
        ("target", json!(42)),
        ("target", json!("not-a-uuid")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListOperationsQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_operations_path_parameter_matches_contract() {
    let path_params = ListOperationsPath {
        project: Uuid(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<ListOperationsPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<ListOperationsPath>(missing).is_err());
    // Only a UUID string is a valid project id; wrong types and malformed ids fail.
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
        value["project"] = invalid.clone();
        assert!(
            serde_json::from_value::<ListOperationsPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<ListOperationsPath>(json!(null)).is_err());
}

#[test]
fn list_operations_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                "kind": "orb.create",
                "state": "succeeded",
                "project_id": PROJECT_EXAMPLE,
                "target": {"type": "orb", "id": TARGET_EXAMPLE, "name": "synthetic-orb"},
                "progress_pct": 100.0,
                "steps": [
                    {"seq": 1, "name": "Reserve capacity", "state": "done", "started_at": "2026-12-19T08:22:00Z", "finished_at": "2026-12-19T08:22:05Z"},
                    {"seq": 2, "name": "Linked clone of Ubuntu 24.04", "state": "done", "started_at": "2026-12-19T08:22:05Z", "finished_at": "2026-12-19T08:23:00Z"}
                ],
                "created_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "synthetic-admin", "kind": "account"},
                "created_at": "2026-12-19T08:22:00Z",
                "started_at": "2026-12-19T08:22:00Z",
                "finished_at": "2026-12-19T08:23:00Z"
            },
            {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                "kind": "orb.resize",
                "state": "running",
                "target": {"type": "orb", "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b18"},
                "steps": [
                    {"seq": 1, "name": "Stop orb", "state": "running", "started_at": "2026-12-21T10:00:00Z"}
                ],
                "result": {"resize_mode": "live"},
                "created_by": {"name": "Nephos", "kind": "strata"},
                "created_at": "2026-12-21T10:00:00Z"
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<OperationList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "id",
        "kind",
        "state",
        "target",
        "steps",
        "created_by",
        "created_at",
    ] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "missing operation.{field}"
        );
    }
    for field in ["type", "id"] {
        let mut value = encoded.clone();
        value["items"][0]["target"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "missing operation.target.{field}"
        );
    }
    for field in ["seq", "name", "state"] {
        let mut value = encoded.clone();
        value["items"][0]["steps"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "missing operation.steps[0].{field}"
        );
    }
    for field in ["name", "kind"] {
        let mut value = encoded.clone();
        value["items"][0]["created_by"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "missing operation.created_by.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("3")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("state", json!("unknown")),
        ("project_id", json!(42)),
        ("target", json!(42)),
        ("progress_pct", json!("half")),
        ("steps", json!({})),
        ("error", json!(42)),
        ("result", json!(42)),
        ("created_by", json!(42)),
        ("created_at", json!(42)),
        ("started_at", json!(42)),
        ("finished_at", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "invalid operation.{field}"
        );
    }
    for (field, invalid) in [
        ("type", json!(42)),
        ("id", json!(42)),
        ("name", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0]["target"][field] = invalid;
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "invalid operation.target.{field}"
        );
    }
    for (field, invalid) in [
        ("seq", json!("1")),
        ("name", json!(42)),
        ("state", json!("unknown")),
        ("started_at", json!(42)),
        ("finished_at", json!(42)),
        ("error", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["items"][0]["steps"][0][field] = invalid;
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "invalid operation.steps[0].{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(42)),
        ("kind", json!("robot")),
    ] {
        let mut value = encoded.clone();
        value["items"][0]["created_by"][field] = invalid;
        assert!(
            serde_json::from_value::<OperationList>(value).is_err(),
            "invalid operation.created_by.{field}"
        );
    }
    // project_id, progress_pct, started_at and finished_at are nullable; the
    // item also deserializes with an explicit null for each of them.
    let mut nullable = encoded.clone();
    nullable["items"][0]["project_id"] = json!(null);
    nullable["items"][0]["progress_pct"] = json!(null);
    nullable["items"][0]["started_at"] = json!(null);
    nullable["items"][0]["finished_at"] = json!(null);
    assert!(serde_json::from_value::<OperationList>(nullable).is_ok());
    // error is a oneOf of Problem or null and result is a nullable object;
    // each accepts null and a well-formed value.
    let mut error_value = encoded.clone();
    error_value["items"][0]["error"] = json!(null);
    assert!(serde_json::from_value::<OperationList>(error_value.clone()).is_ok());
    error_value["items"][0]["error"] = json!({
        "type": "https://nephos.dev/problems/not-found",
        "title": "Not Found",
        "status": 404,
        "code": "NOT_FOUND"
    });
    assert!(serde_json::from_value::<OperationList>(error_value).is_ok());
    let mut result_value = encoded.clone();
    result_value["items"][0]["result"] = json!(null);
    assert!(serde_json::from_value::<OperationList>(result_value.clone()).is_ok());
    result_value["items"][0]["result"] = json!({"resize_mode": "live"});
    assert!(serde_json::from_value::<OperationList>(result_value).is_ok());
    // target.name is a non-nullable optional, so an explicit null is rejected.
    let mut null_name = encoded.clone();
    null_name["items"][0]["target"]["name"] = json!(null);
    assert!(serde_json::from_value::<OperationList>(null_name).is_err());

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<OperationList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(serde_json::from_value::<OperationList>(json!({"items": [], "total_size": 0})).is_ok());
    assert!(serde_json::from_value::<OperationList>(json!({"total_size": 0})).is_err());

    // The list carries operation data only: the fully populated item exposes
    // exactly the declared properties and no serialized value contains
    // credential material.
    let mut keys: Vec<&str> = encoded["items"][0]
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
            "started_at",
            "state",
            "steps",
            "target"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }

    // Declared response statuses: 200, 400, 401, 403, 404 and 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
}

#[test]
fn list_operations_problem_responses_match_contract() {
    // listOperations declares 400, 401, 403, 404, 429 and a default
    // ServerError; the fixtures below cover the four declared problem bodies.
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller is below the viewer role floor
    // (x-min-role: viewer, T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: NOT_FOUND also covers projects the caller may not see, so ids
    // don't leak (T12).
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
