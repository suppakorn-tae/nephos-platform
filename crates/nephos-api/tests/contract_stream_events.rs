//! Verify streamEvents request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Value, json};
use std::collections::BTreeMap;

// GET /api/v1/events is the live event stream. It has no path parameters and
// no request body; its role floor is x-min-role: self and it is read-only
// (x-write: false). The global security schemes apply: session cookie or
// bearer token. The declared parameters are the optional Last-Event-ID
// header — the browser sets it on reconnect to the last notification id seen,
// so missed notifications replay first (D-73) — and the optional project
// query parameter, a uuid that also streams that project's resource and
// operation events. The 200 response is text/event-stream; each event's data:
// field carries one EventEnvelope JSON and its event: field repeats the type.
struct StreamEventsRequest {
    method: Method,
    path: &'static str,
    query: StreamEventsQuery,
    headers: StreamEventsHeaders,
    body: Option<()>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The project query parameter is a string in uuid format, so the mirror
// rejects any other text.
#[derive(Debug, PartialEq)]
struct ProjectId(String);

impl Serialize for ProjectId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ProjectId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("project must be a UUID string"));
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

// The contract's synthetic examples: the project parameter value and the last
// event id (an outbox id) the fixture resumes from.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const LAST_EVENT_ID_EXAMPLE: &str = "4711";
const AT_EXAMPLE: &str = "2026-12-19T08:22:00Z";
const NEPHOS_VERSION_EXAMPLE: &str = "0.2.0";

// The typed mirror of the query parameters: {"project": <uuid string>}. The
// parameter is optional and non-nullable; omitting it streams notifications
// and cluster status only.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct StreamEventsQuery {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    project: Option<ProjectId>,
}

// The typed mirror of the request headers: {"Last-Event-ID": <string>}. The
// header is optional and non-nullable; the contract declares it a string even
// though the notification id it carries is numeric.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StreamEventsHeaders {
    #[serde(
        rename = "Last-Event-ID",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    last_event_id: Option<String>,
}

// EventType: the eight event types the stream declares. hello opens the
// stream after authorized notification replay; notification.created is the
// only durable type and carries an SSE id; all others carry no id and are not
// replayed.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
enum EventType {
    #[serde(rename = "hello")]
    Hello,
    #[serde(rename = "notification.created")]
    NotificationCreated,
    #[serde(rename = "resource.changed")]
    ResourceChanged,
    #[serde(rename = "operation.updated")]
    OperationUpdated,
    #[serde(rename = "incident.changed")]
    IncidentChanged,
    #[serde(rename = "cluster.status")]
    ClusterStatus,
    #[serde(rename = "session.expiring")]
    SessionExpiring,
    #[serde(rename = "resync")]
    Resync,
}

// Ref: a reference to another resource, with its name for display; id and
// name are both required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// Notification: id (the outbox id, also the SSE event id), title, body,
// created_at and read are required. project_id, incident_id and link are
// nullable optional strings.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Notification {
    id: i64,
    title: String,
    body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    incident_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    link: Option<String>,
    created_at: String,
    read: bool,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum ResourceChange {
    Created,
    Updated,
    Deleted,
}

// ResourceChanged: data of resource.changed. resource_type, id and change are
// required; state and etag are nullable optional strings.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResourceChanged {
    resource_type: String,
    id: String,
    change: ResourceChange,
    #[serde(skip_serializing_if = "Option::is_none")]
    state: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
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

// Actor: name and kind are required; id is a nullable optional uuid string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Actor {
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    name: String,
    kind: ActorKind,
}

// OperationTarget: type and id are required; name is a non-nullable optional
// string, so an explicit null is rejected.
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
// and error are nullable optional strings.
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

// Operation: data of operation.updated. id, kind, state, target, steps,
// created_by and created_at are required; project_id, progress_pct, error,
// result, started_at and finished_at are nullable optional fields.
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum IncidentSeverity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum IncidentStatus {
    Open,
    Acknowledged,
    Resolved,
}

// IncidentResource: the inline resource object of Incident; the contract
// declares none of its properties required and none nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct IncidentResource {
    #[serde(
        rename = "type",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    resource_type: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    id: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    name: Option<String>,
}

// Incident: data of incident.changed. id, kind, severity, message, status and
// raised_at are required; policy, project_id, resource, acknowledged_by,
// acknowledged_at, resolved_at and peak are nullable optionals.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Incident {
    id: String,
    kind: String,
    severity: IncidentSeverity,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource: Option<IncidentResource>,
    message: String,
    status: IncidentStatus,
    raised_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    acknowledged_by: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    acknowledged_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resolved_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    peak: Option<f64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Quorum {
    Holds,
    Lost,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
enum ClusterHealth {
    Healthy,
    Degraded,
    #[serde(rename = "read_only")]
    ReadOnly,
}

// ClusterDownNode: the node a cluster.status down entry names; node and since
// are both required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ClusterDownNode {
    node: Ref,
    since: String,
}

// ClusterStatus: data of cluster.status. quorum, voters_up, voters, nodes_up,
// nodes and status are required; leader is nullable and stand_ins, down,
// nephos_version and term are non-nullable optionals.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ClusterStatus {
    quorum: Quorum,
    voters_up: i64,
    voters: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    leader: Option<Ref>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    stand_ins: Option<Vec<Ref>>,
    nodes_up: i64,
    nodes: i64,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    down: Option<Vec<ClusterDownNode>>,
    status: ClusterHealth,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    nephos_version: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    term: Option<i64>,
}

// SseHello: data of the hello event. Every property is an optional
// non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SseHello {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    leader: Option<Ref>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    term: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    nephos_version: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    replayed: Option<i64>,
}

// SseSessionExpiring: data of session.expiring; expires_at is required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SseSessionExpiring {
    expires_at: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ResyncReason {
    LeaderChanged,
    BufferOverflow,
    TooOld,
}

// SseResync: data of resync; reason is required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SseResync {
    reason: ResyncReason,
}

// EventEnvelope.data is an anyOf over the eight payload schemas. The untagged
// mirror tries the discriminating variants first and SseHello last, because
// every one of its properties is optional.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(untagged)]
enum EventData {
    Notification(Notification),
    ResourceChanged(ResourceChanged),
    Operation(Operation),
    Incident(Incident),
    ClusterStatus(ClusterStatus),
    SessionExpiring(SseSessionExpiring),
    Resync(SseResync),
    Hello(SseHello),
}

// Every data branch is an object schema, so the field deserializer rejects
// anything that is not a JSON object before trying the branches; the untagged
// enum alone would also accept positional sequences.
fn deserialize_event_data<'de, D>(deserializer: D) -> Result<EventData, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Value::deserialize(deserializer)?;
    if !value.is_object() {
        return Err(D::Error::custom("data must be an event payload object"));
    }
    serde_json::from_value::<EventData>(value).map_err(D::Error::custom)
}

// EventEnvelope: the JSON in each SSE data: field. type, at and data are
// required; project_id is a nullable optional uuid string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct EventEnvelope {
    #[serde(rename = "type")]
    event_type: EventType,
    at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    #[serde(deserialize_with = "deserialize_event_data")]
    data: EventData,
}

// The declared 200 media type and the keep-alive comment the contract names.
const SUCCESS_MEDIA_TYPE: &str = "text/event-stream";
const PING_COMMENT: &str = ": ping";

fn notification_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::NotificationCreated,
        at: AT_EXAMPLE.into(),
        project_id: Some(PROJECT_EXAMPLE.into()),
        data: EventData::Notification(Notification {
            id: 4711,
            title: "Synthetic quota warning".into(),
            body: "Synthetic project approached its quota limit.".into(),
            project_id: Some(PROJECT_EXAMPLE.into()),
            incident_id: None,
            link: None,
            created_at: AT_EXAMPLE.into(),
            read: false,
        }),
    }
}

fn hello_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::Hello,
        at: AT_EXAMPLE.into(),
        project_id: None,
        data: EventData::Hello(SseHello {
            leader: Some(Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into(),
                name: "synthetic-node-1".into(),
            }),
            term: Some(5),
            nephos_version: Some(NEPHOS_VERSION_EXAMPLE.into()),
            replayed: Some(2),
        }),
    }
}

fn resource_changed_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::ResourceChanged,
        at: AT_EXAMPLE.into(),
        project_id: Some(PROJECT_EXAMPLE.into()),
        data: EventData::ResourceChanged(ResourceChanged {
            resource_type: "orb".into(),
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            change: ResourceChange::Updated,
            state: Some("running".into()),
            etag: Some("\"orb-v2\"".into()),
        }),
    }
}

fn operation_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::OperationUpdated,
        at: AT_EXAMPLE.into(),
        project_id: Some(PROJECT_EXAMPLE.into()),
        data: EventData::Operation(Operation {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: "orb.create".into(),
            state: OperationState::Running,
            project_id: Some(PROJECT_EXAMPLE.into()),
            target: OperationTarget {
                target_type: "orb".into(),
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
                name: Some("synthetic-orb".into()),
            },
            progress_pct: Some(45.0),
            steps: vec![OperationStep {
                seq: 1,
                name: "Provision base volume".into(),
                state: OperationStepState::Running,
                started_at: Some(AT_EXAMPLE.into()),
                finished_at: None,
                error: None,
            }],
            error: None,
            result: None,
            created_by: Actor {
                id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into()),
                name: "synthetic-user".into(),
                kind: ActorKind::Account,
            },
            created_at: AT_EXAMPLE.into(),
            started_at: Some(AT_EXAMPLE.into()),
            finished_at: None,
        }),
    }
}

fn incident_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::IncidentChanged,
        at: AT_EXAMPLE.into(),
        project_id: None,
        data: EventData::Incident(Incident {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0b".into(),
            kind: "node_down".into(),
            severity: IncidentSeverity::Warning,
            policy: None,
            project_id: None,
            resource: Some(IncidentResource {
                resource_type: Some("node".into()),
                id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0c".into()),
                name: Some("synthetic-node-2".into()),
            }),
            message: "Synthetic node stopped reporting.".into(),
            status: IncidentStatus::Open,
            raised_at: AT_EXAMPLE.into(),
            acknowledged_by: None,
            acknowledged_at: None,
            resolved_at: None,
            peak: None,
        }),
    }
}

fn cluster_status_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::ClusterStatus,
        at: AT_EXAMPLE.into(),
        project_id: None,
        data: EventData::ClusterStatus(ClusterStatus {
            quorum: Quorum::Holds,
            voters_up: 3,
            voters: 3,
            leader: Some(Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0a".into(),
                name: "synthetic-node-1".into(),
            }),
            stand_ins: None,
            nodes_up: 3,
            nodes: 3,
            down: Some(vec![]),
            status: ClusterHealth::Healthy,
            nephos_version: Some(NEPHOS_VERSION_EXAMPLE.into()),
            term: Some(5),
        }),
    }
}

fn session_expiring_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::SessionExpiring,
        at: AT_EXAMPLE.into(),
        project_id: None,
        data: EventData::SessionExpiring(SseSessionExpiring {
            expires_at: "2026-12-19T20:22:00Z".into(),
        }),
    }
}

fn resync_envelope() -> EventEnvelope {
    EventEnvelope {
        event_type: EventType::Resync,
        at: AT_EXAMPLE.into(),
        project_id: None,
        data: EventData::Resync(SseResync {
            reason: ResyncReason::BufferOverflow,
        }),
    }
}

// Render one SSE event: an optional id: line, the event: line repeating the
// envelope type, and the data: line with the envelope JSON, terminated by a
// blank line.
fn render_sse_frame(event_id: Option<i64>, envelope: &EventEnvelope) -> String {
    let mut frame = String::new();
    if let Some(id) = event_id {
        frame.push_str(&format!("id: {id}\n"));
    }
    let event_type = serde_json::to_value(&envelope.event_type)
        .unwrap()
        .as_str()
        .expect("event type is a string")
        .to_string();
    let data = serde_json::to_string(envelope).unwrap();
    frame.push_str(&format!("event: {event_type}\ndata: {data}\n\n"));
    frame
}

#[test]
fn stream_events_request_matches_contract() {
    let request = StreamEventsRequest {
        method: Method::GET,
        path: "/api/v1/events",
        query: StreamEventsQuery {
            project: Some(ProjectId(PROJECT_EXAMPLE.into())),
        },
        headers: StreamEventsHeaders {
            last_event_id: Some(LAST_EVENT_ID_EXAMPLE.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/events");
    assert!(request.body.is_none());
    // The typed query mirror carries the project parameter under its wire name.
    let query = serde_json::to_value(&request.query).unwrap();
    assert_eq!(query, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<StreamEventsQuery>(query).unwrap(),
        request.query
    );
    // The typed header mirror keeps the Last-Event-ID wire casing.
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"Last-Event-ID": LAST_EVENT_ID_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<StreamEventsHeaders>(headers).unwrap(),
        request.headers
    );
    // Both parameters are optional: with neither, the stream carries
    // notifications and cluster status only.
    assert_eq!(
        serde_json::from_value::<StreamEventsQuery>(json!({})).unwrap(),
        StreamEventsQuery::default()
    );
    assert_eq!(
        serde_json::to_value(StreamEventsHeaders {
            last_event_id: None
        })
        .unwrap(),
        json!({})
    );
    // project is a uuid string: reject wrong types, explicit null and
    // non-uuid text.
    for invalid in [
        json!(42),
        json!(null),
        json!([]),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
    ] {
        assert!(
            serde_json::from_value::<StreamEventsQuery>(json!({"project": invalid})).is_err(),
            "invalid project"
        );
    }
    // Last-Event-ID is a string in the contract even though the notification
    // id it carries is numeric: reject wrong types and explicit null.
    for invalid in [json!(42), json!(null), json!([]), json!(true)] {
        assert!(
            serde_json::from_value::<StreamEventsHeaders>(json!({"Last-Event-ID": invalid}))
                .is_err(),
            "invalid Last-Event-ID"
        );
    }
}

#[test]
fn stream_events_success_response_matches_contract() {
    // The declared 200 media type is text/event-stream, not application/json:
    // the body is a sequence of SSE events whose data: field carries one
    // EventEnvelope JSON each.
    assert_eq!(SUCCESS_MEDIA_TYPE, "text/event-stream");
    // Declared response statuses: 200, 400, 401, 403, 404 and 429, plus the
    // default ServerError.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);

    let fixture = notification_envelope();
    let encoded = serde_json::to_value(&fixture).unwrap();
    // A fully populated envelope exposes exactly the declared properties.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(keys, ["at", "data", "project_id", "type"]);
    assert_eq!(
        serde_json::from_value::<EventEnvelope>(encoded.clone()).unwrap(),
        fixture
    );
    // type, at and data are required.
    for field in ["type", "at", "data"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<EventEnvelope>(value).is_err(),
            "missing {field}"
        );
    }
    // Wrong types and out-of-enum values are rejected.
    for (field, invalid) in [
        ("type", json!("ping")),
        ("type", json!(42)),
        ("at", json!(42)),
        ("at", json!(null)),
        ("project_id", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<EventEnvelope>(value).is_err(),
            "invalid {field}"
        );
    }
    // data is an anyOf over object schemas: non-objects match no branch.
    for invalid in [
        json!(42),
        json!("envelope"),
        json!([]),
        json!(true),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["data"] = invalid;
        assert!(
            serde_json::from_value::<EventEnvelope>(value).is_err(),
            "invalid data"
        );
    }
    // project_id is a nullable optional: an explicit null and an absent field
    // both decode to None.
    let mut nullable = encoded.clone();
    nullable["project_id"] = json!(null);
    assert_eq!(
        serde_json::from_value::<EventEnvelope>(nullable)
            .unwrap()
            .project_id,
        None
    );
    let mut absent = encoded.clone();
    absent.as_object_mut().unwrap().remove("project_id");
    assert_eq!(
        serde_json::from_value::<EventEnvelope>(absent)
            .unwrap()
            .project_id,
        None
    );
    // The hello envelope omits project_id entirely on serialization.
    assert!(
        serde_json::to_value(hello_envelope())
            .unwrap()
            .get("project_id")
            .is_none()
    );
}

#[test]
fn stream_events_event_types_match_contract() {
    // Every declared event type round-trips with a representative synthetic
    // payload for its data branch.
    let envelopes = [
        (hello_envelope(), "hello"),
        (notification_envelope(), "notification.created"),
        (resource_changed_envelope(), "resource.changed"),
        (operation_envelope(), "operation.updated"),
        (incident_envelope(), "incident.changed"),
        (cluster_status_envelope(), "cluster.status"),
        (session_expiring_envelope(), "session.expiring"),
        (resync_envelope(), "resync"),
    ];
    assert_eq!(envelopes.len(), 8);
    for (envelope, expected_type) in envelopes {
        let encoded = serde_json::to_value(&envelope).unwrap();
        assert_eq!(encoded["type"], json!(expected_type));
        assert_eq!(encoded["at"], json!(AT_EXAMPLE));
        assert!(encoded.get("data").is_some());
        assert_eq!(
            serde_json::from_value::<EventEnvelope>(encoded).unwrap(),
            envelope
        );
    }
    // The payload types reject values outside their declared enums and
    // missing required fields.
    assert!(serde_json::from_value::<SseResync>(json!({"reason": "bogus"})).is_err());
    assert!(serde_json::from_value::<SseResync>(json!({})).is_err());
    assert!(serde_json::from_value::<SseSessionExpiring>(json!({"expires_at": 42})).is_err());
    assert!(serde_json::from_value::<SseSessionExpiring>(json!({})).is_err());
    assert!(
        serde_json::from_value::<ResourceChanged>(
            json!({"resource_type": "orb", "id": PROJECT_EXAMPLE, "change": "exploded"})
        )
        .is_err()
    );
    assert!(serde_json::from_value::<ResourceChanged>(json!({"resource_type": "orb"})).is_err());
    assert!(
        serde_json::from_value::<Incident>(
            json!({"id": PROJECT_EXAMPLE, "kind": "node_down", "severity": "bogus",
                   "message": "m", "status": "open", "raised_at": AT_EXAMPLE})
        )
        .is_err()
    );
    assert!(
        serde_json::from_value::<Incident>(
            json!({"id": PROJECT_EXAMPLE, "kind": "node_down", "severity": "warning",
                   "message": "m", "status": "open"})
        )
        .is_err()
    );
    assert!(
        serde_json::from_value::<Notification>(json!({"id": "4711", "title": "t", "body": "b",
            "created_at": AT_EXAMPLE, "read": false}))
        .is_err()
    );
}

#[test]
fn stream_events_sse_frame_matches_contract() {
    // Each SSE event carries an event: line repeating the envelope type and a
    // data: line with the envelope JSON. notification.created is durable and
    // carries an SSE id — the outbox id the bell resumes from (D-73); the
    // hello event that opens the stream carries no id line.
    let envelope = notification_envelope();
    let frame = render_sse_frame(Some(4711), &envelope);
    assert!(frame.starts_with("id: 4711\nevent: notification.created\ndata: "));
    assert!(frame.ends_with("\n\n"));
    let data_line = frame
        .lines()
        .find_map(|line| line.strip_prefix("data: "))
        .expect("data line");
    assert_eq!(
        serde_json::from_str::<EventEnvelope>(data_line).unwrap(),
        envelope
    );
    let event_line = frame
        .lines()
        .find_map(|line| line.strip_prefix("event: "))
        .expect("event line");
    assert_eq!(event_line, "notification.created");
    let hello_frame = render_sse_frame(None, &hello_envelope());
    assert!(hello_frame.starts_with("event: hello\ndata: "));
    // A ": ping" comment line every 15 s keeps proxies open; a comment line
    // is not an event.
    let ping = format!("{PING_COMMENT}\n\n");
    assert!(ping.starts_with(':'));
    assert!(
        ping.lines()
            .all(|line| line.is_empty() || line.starts_with(':'))
    );
}

#[test]
fn stream_events_problem_responses_match_contract() {
    // streamEvents declares 400, 401, 403, 404, 429 and a default
    // ServerError; the fixtures below cover the four declared problem bodies
    // named by the task: 401, 403, 404 and 429. 400 and the default share the
    // shared Problem shapes covered elsewhere, and no other status (e.g. 503)
    // is declared for this operation.
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller is below the self role floor
    // (x-min-role: self).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: the project query parameter names a project the caller may not
    // see, so ids don't leak (T12).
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
}
