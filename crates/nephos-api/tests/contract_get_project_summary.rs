//! Verify getProjectSummary request and response fixtures against the API contract.

use std::collections::BTreeMap;

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /api/v1/projects/{project}/summary carries the project id as a required
// UUID path parameter. The operation declares no headers, no query parameters
// and no request body, and its role floor is viewer (x-min-role: viewer).
struct GetProjectSummaryRequest {
    method: Method,
    path: String,
    path_params: GetProjectSummaryPath,
    body: Option<()>,
}

// The project path parameter is a string in uuid format
// (components/parameters/ProjectId), so the mirror rejects any other text.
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

// The typed mirror of the path template: {"project": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetProjectSummaryPath {
    project: ProjectId,
}

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// An optional member that is not nullable: omitting it is fine, an explicit
// null is rejected.
fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// ProjectSummary: project, counts and quotas are required; recent_activity
// and cluster are optional non-nullable members.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ProjectSummary {
    project: Project,
    counts: Counts,
    quotas: Quotas,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    recent_activity: Option<Vec<AuditEvent>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    cluster: Option<ClusterStatus>,
}

// Project: id, name and created_at are required. description, created_by and
// my_role are nullable optionals; etag is a readOnly optional non-nullable
// string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Project {
    id: String,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_by: Option<Ref>,
    created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    my_role: Option<Role>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
}

// Counts: the contract lists no required properties, so every group is an
// optional non-nullable object.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Counts {
    #[serde(skip_serializing_if = "Option::is_none")]
    orbs: Option<ResourceCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sparks: Option<ResourceCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cubes: Option<ResourceCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    volumes: Option<ResourceCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    backups: Option<ResourceCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    alerts: Option<ResourceCount>,
    #[serde(
        default,
        deserialize_with = "present_vpc_count",
        skip_serializing_if = "Option::is_none"
    )]
    vpcs: Option<ResourceCount>,
}

// VPC counts have no state breakdown and reject other properties.
fn present_vpc_count<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<ResourceCount>, D::Error> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct VpcCount {
        total: i64,
    }
    let count = VpcCount::deserialize(deserializer)?;
    Ok(Some(ResourceCount {
        total: count.total,
        by_state: None,
    }))
}

// A present counts group requires total; by_state is an optional non-nullable
// map of state name to count.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ResourceCount {
    total: i64,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    by_state: Option<BTreeMap<String, i64>>,
}

// Quotas: project_id and lines are required; etag is a readOnly optional
// non-nullable string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Quotas {
    project_id: String,
    lines: Vec<QuotaLine>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaSource {
    Project,
    ClusterDefault,
    None,
}

// QuotaLine: resource, used, cap and source are all required. cap is
// nullable (null = unlimited, 0 = none allowed, D-90), so the mirror always
// serializes it and never skips it.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaLine {
    resource: QuotaResource,
    used: i64,
    cap: Option<i64>,
    source: QuotaSource,
}

// AuditEvent: append-only activity rows (H-44). id, at, actor, action,
// resource_type, resource_id and summary are required. via_token, project_id
// and resource_name are nullable optionals; detail is an optional
// non-nullable free-form object.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AuditEvent {
    id: i64,
    at: String,
    actor: Actor,
    #[serde(skip_serializing_if = "Option::is_none")]
    via_token: Option<Ref>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
    action: AuditAction,
    resource_type: String,
    resource_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource_name: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    detail: Option<BTreeMap<String, serde_json::Value>>,
    summary: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AuditAction {
    Create,
    Update,
    Delete,
}

// Actor: name and kind are required; id is an optional nullable UUID string.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Actor {
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    name: String,
    kind: ActorKind,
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

// ClusterStatus: quorum, voters_up, voters, nodes_up, nodes and status are
// required. leader is a nullable optional; stand_ins, down, nephos_version
// and term are optional non-nullable members.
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
    down: Option<Vec<DownNode>>,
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Quorum {
    Holds,
    Lost,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ClusterHealth {
    Healthy,
    Degraded,
    ReadOnly,
}

// A node that is down, with the instant it started being down.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DownNode {
    node: Ref,
    since: String,
}

// The synthetic dashboard read: one project, its counts, quotas, a couple of
// audit rows and the cluster pill. Every value is synthetic.
fn synthetic_summary() -> ProjectSummary {
    ProjectSummary {
        project: Project {
            id: PROJECT_EXAMPLE.into(),
            name: "synthetic-project".into(),
            description: Some("Synthetic project for contract fixtures".into()),
            created_by: Some(Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                name: "synthetic-user".into(),
            }),
            created_at: "2026-12-19T08:22:00Z".into(),
            // The dashboard caller holds the viewer role floor.
            my_role: Some(Role::Viewer),
            etag: Some("\"project-v1\"".into()),
        },
        counts: Counts {
            orbs: Some(ResourceCount {
                total: 3,
                by_state: Some(BTreeMap::from([
                    ("running".to_string(), 2),
                    ("stopped".to_string(), 1),
                ])),
            }),
            sparks: Some(ResourceCount {
                total: 1,
                by_state: Some(BTreeMap::from([("running".to_string(), 1)])),
            }),
            // cubes and alerts carry no state breakdown in this read.
            cubes: Some(ResourceCount {
                total: 0,
                by_state: None,
            }),
            volumes: Some(ResourceCount {
                total: 2,
                by_state: Some(BTreeMap::from([("attached".to_string(), 2)])),
            }),
            backups: Some(ResourceCount {
                total: 1,
                by_state: Some(BTreeMap::from([("ready".to_string(), 1)])),
            }),
            alerts: Some(ResourceCount {
                total: 0,
                by_state: None,
            }),
            vpcs: Some(ResourceCount {
                total: 2,
                by_state: None,
            }),
        },
        quotas: Quotas {
            project_id: PROJECT_EXAMPLE.into(),
            lines: vec![
                QuotaLine {
                    resource: QuotaResource::Millivcpu,
                    used: 1500,
                    cap: Some(4000),
                    source: QuotaSource::Project,
                },
                // cap null means unlimited (D-90).
                QuotaLine {
                    resource: QuotaResource::RamMib,
                    used: 2048,
                    cap: None,
                    source: QuotaSource::ClusterDefault,
                },
                // cap 0 means none allowed (D-90).
                QuotaLine {
                    resource: QuotaResource::PublicIp,
                    used: 1,
                    cap: Some(0),
                    source: QuotaSource::Project,
                },
            ],
            etag: Some("\"quotas-v1\"".into()),
        },
        recent_activity: Some(vec![
            AuditEvent {
                id: 17,
                at: "2026-12-19T08:22:00Z".into(),
                actor: Actor {
                    id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into()),
                    name: "synthetic-user".into(),
                    kind: ActorKind::Account,
                },
                via_token: Some(Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10".into(),
                    name: "synthetic-token".into(),
                }),
                project_id: Some(PROJECT_EXAMPLE.into()),
                action: AuditAction::Create,
                resource_type: "orb".into(),
                resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
                resource_name: Some("synthetic-orb".into()),
                detail: Some(BTreeMap::from([("state".to_string(), json!("pending"))])),
                summary: "Created orb synthetic-orb".into(),
            },
            // The minimal row carries only the required fields.
            AuditEvent {
                id: 18,
                at: "2026-12-19T08:25:00Z".into(),
                actor: Actor {
                    id: None,
                    name: "Nephos".into(),
                    kind: ActorKind::Nephos,
                },
                via_token: None,
                project_id: None,
                action: AuditAction::Delete,
                resource_type: "backup".into(),
                resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11".into(),
                resource_name: None,
                detail: None,
                summary: "Deleted backup synthetic-backup".into(),
            },
        ]),
        cluster: Some(ClusterStatus {
            quorum: Quorum::Holds,
            voters_up: 3,
            voters: 3,
            leader: Some(Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12".into(),
                name: "n1".into(),
            }),
            stand_ins: None,
            nodes_up: 3,
            nodes: 3,
            down: None,
            status: ClusterHealth::Healthy,
            nephos_version: Some("0.1.0".into()),
            term: Some(7),
        }),
    }
}

#[test]
fn get_project_summary_request_matches_contract() {
    let path_params = GetProjectSummaryPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let request = GetProjectSummaryRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/summary"),
        path_params,
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/summary"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed project parameter under the /api/v1
    // prefix and ends at the /summary template suffix. The operation declares
    // no headers, so the typed request carries only the path parameter.
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{}/summary", request.path_params.project.0)
    );
}

#[test]
fn get_project_summary_path_parameter_matches_contract() {
    let path_params = GetProjectSummaryPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<GetProjectSummaryPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<GetProjectSummaryPath>(missing).is_err());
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
            serde_json::from_value::<GetProjectSummaryPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<GetProjectSummaryPath>(json!(null)).is_err());
}

#[test]
fn get_project_summary_vpc_count_has_only_total() {
    let encoded = serde_json::to_value(synthetic_summary()).unwrap();
    assert_eq!(encoded["counts"]["vpcs"], json!({"total": 2}));
    for invalid in [
        json!({}),
        json!({"total": "2"}),
        json!({"total": 2, "by_state": {}}),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["counts"]["vpcs"] = invalid;
        assert!(serde_json::from_value::<ProjectSummary>(value).is_err());
    }
}

#[test]
fn get_project_summary_success_response_matches_contract() {
    // 200 returns everything the project dashboard shows (G6, M2.7) in one read.
    let fixture = synthetic_summary();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "project": {
                "id": PROJECT_EXAMPLE,
                "name": "synthetic-project",
                "description": "Synthetic project for contract fixtures",
                "created_by": {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                    "name": "synthetic-user"
                },
                "created_at": "2026-12-19T08:22:00Z",
                "my_role": "viewer",
                "etag": "\"project-v1\""
            },
            "counts": {
                "orbs": {"total": 3, "by_state": {"running": 2, "stopped": 1}},
                "sparks": {"total": 1, "by_state": {"running": 1}},
                "cubes": {"total": 0},
                "volumes": {"total": 2, "by_state": {"attached": 2}},
                "backups": {"total": 1, "by_state": {"ready": 1}},
                "alerts": {"total": 0},
                "vpcs": {"total": 2}
            },
            "quotas": {
                "project_id": PROJECT_EXAMPLE,
                "lines": [
                    {"resource": "millivcpu", "used": 1500, "cap": 4000, "source": "project"},
                    {"resource": "ram_mib", "used": 2048, "cap": null, "source": "cluster_default"},
                    {"resource": "public_ip", "used": 1, "cap": 0, "source": "project"}
                ],
                "etag": "\"quotas-v1\""
            },
            "recent_activity": [
                {
                    "id": 17,
                    "at": "2026-12-19T08:22:00Z",
                    "actor": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                        "name": "synthetic-user",
                        "kind": "account"
                    },
                    "via_token": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10",
                        "name": "synthetic-token"
                    },
                    "project_id": PROJECT_EXAMPLE,
                    "action": "create",
                    "resource_type": "orb",
                    "resource_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                    "resource_name": "synthetic-orb",
                    "detail": {"state": "pending"},
                    "summary": "Created orb synthetic-orb"
                },
                {
                    "id": 18,
                    "at": "2026-12-19T08:25:00Z",
                    "actor": {"name": "Nephos", "kind": "nephos"},
                    "action": "delete",
                    "resource_type": "backup",
                    "resource_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11",
                    "summary": "Deleted backup synthetic-backup"
                }
            ],
            "cluster": {
                "quorum": "holds",
                "voters_up": 3,
                "voters": 3,
                "leader": {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12",
                    "name": "n1"
                },
                "nodes_up": 3,
                "nodes": 3,
                "status": "healthy",
                "nephos_version": "0.1.0",
                "term": 7
            }
        })
    );
    assert_eq!(
        serde_json::from_value::<ProjectSummary>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

    // Required fields: project, counts and quotas at the top level.
    for field in ["project", "counts", "quotas"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing {field}"
        );
    }
    // Required fields of the nested project.
    for field in ["id", "name", "created_at"] {
        let mut missing = encoded.clone();
        missing["project"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing project.{field}"
        );
    }
    // Every counts group is optional, but a present group requires total.
    let mut missing_total = encoded.clone();
    missing_total["counts"]["orbs"]
        .as_object_mut()
        .unwrap()
        .remove("total");
    assert!(
        serde_json::from_value::<ProjectSummary>(missing_total).is_err(),
        "missing counts.orbs.total"
    );
    // Required fields of the quotas and of each quota line.
    for field in ["project_id", "lines"] {
        let mut missing = encoded.clone();
        missing["quotas"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing quotas.{field}"
        );
    }
    for field in ["resource", "used", "source"] {
        let mut missing = encoded.clone();
        missing["quotas"]["lines"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing quota line {field}"
        );
    }
    // Required fields of the audit rows and of their actors.
    for field in [
        "id",
        "at",
        "actor",
        "action",
        "resource_type",
        "resource_id",
        "summary",
    ] {
        let mut missing = encoded.clone();
        missing["recent_activity"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing audit event {field}"
        );
    }
    for field in ["name", "kind"] {
        let mut missing = encoded.clone();
        missing["recent_activity"][0]["actor"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing actor {field}"
        );
    }
    // Required fields of the cluster status.
    for field in [
        "quorum",
        "voters_up",
        "voters",
        "nodes_up",
        "nodes",
        "status",
    ] {
        let mut missing = encoded.clone();
        missing["cluster"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ProjectSummary>(missing).is_err(),
            "missing cluster {field}"
        );
    }

    // Wrong types at the top level are rejected.
    for (field, invalid) in [
        ("project", json!(42)),
        ("counts", json!("3")),
        ("quotas", json!(false)),
        ("recent_activity", json!({})),
        ("cluster", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid {field}"
        );
    }
    // Wrong types and unknown enum values in the nested members.
    for (field, invalid) in [
        ("id", json!(42)),
        ("name", json!(false)),
        ("created_at", json!(42)),
        ("my_role", json!("admin")),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["project"][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid project.{field}"
        );
    }
    let mut invalid_total = encoded.clone();
    invalid_total["counts"]["orbs"]["total"] = json!("3");
    assert!(
        serde_json::from_value::<ProjectSummary>(invalid_total).is_err(),
        "invalid counts.orbs.total"
    );
    let mut invalid_by_state = encoded.clone();
    invalid_by_state["counts"]["orbs"]["by_state"] = json!([]);
    assert!(
        serde_json::from_value::<ProjectSummary>(invalid_by_state).is_err(),
        "invalid counts.orbs.by_state"
    );
    for (field, invalid) in [
        ("project_id", json!(42)),
        ("lines", json!({})),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["quotas"][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid quotas.{field}"
        );
    }
    for (field, invalid) in [
        ("resource", json!("not-a-resource")),
        ("used", json!("1500")),
        ("cap", json!("4000")),
        ("source", json!("system")),
    ] {
        let mut value = encoded.clone();
        value["quotas"]["lines"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid quota line {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("17")),
        ("action", json!("restart")),
        ("actor", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["recent_activity"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid audit event {field}"
        );
    }
    let mut invalid_kind = encoded.clone();
    invalid_kind["recent_activity"][0]["actor"]["kind"] = json!("robot");
    assert!(
        serde_json::from_value::<ProjectSummary>(invalid_kind).is_err(),
        "invalid actor.kind"
    );
    for (field, invalid) in [
        ("quorum", json!("split")),
        ("status", json!("ok")),
        ("voters_up", json!("3")),
        ("nephos_version", json!(42)),
        ("term", json!("7")),
    ] {
        let mut value = encoded.clone();
        value["cluster"][field] = invalid;
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "invalid cluster {field}"
        );
    }

    // Only project, counts and quotas are required; every other member may be
    // omitted, and the nullable optionals also accept an explicit null.
    let minimal = ProjectSummary {
        project: Project {
            id: PROJECT_EXAMPLE.into(),
            name: "synthetic-project".into(),
            description: None,
            created_by: None,
            created_at: "2026-12-19T08:22:00Z".into(),
            my_role: None,
            etag: None,
        },
        counts: Counts {
            orbs: Some(ResourceCount {
                total: 0,
                by_state: None,
            }),
            sparks: None,
            cubes: None,
            volumes: None,
            backups: None,
            alerts: None,
            vpcs: None,
        },
        quotas: Quotas {
            project_id: PROJECT_EXAMPLE.into(),
            lines: vec![],
            etag: None,
        },
        recent_activity: None,
        cluster: None,
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "project": {
                "id": PROJECT_EXAMPLE,
                "name": "synthetic-project",
                "created_at": "2026-12-19T08:22:00Z"
            },
            "counts": {"orbs": {"total": 0}},
            "quotas": {"project_id": PROJECT_EXAMPLE, "lines": []}
        })
    );
    assert_eq!(
        serde_json::from_value::<ProjectSummary>(minimal_encoded.clone()).unwrap(),
        minimal
    );
    assert!(
        serde_json::from_value::<ProjectSummary>(json!({
            "project": {
                "id": PROJECT_EXAMPLE,
                "name": "synthetic-project",
                "created_at": "2026-12-19T08:22:00Z",
                "description": null,
                "created_by": null,
                "my_role": null
            },
            "counts": {},
            "quotas": {"project_id": PROJECT_EXAMPLE, "lines": []}
        }))
        .is_ok()
    );

    // The optional non-nullable members reject an explicit null.
    let mut null_project_etag = encoded.clone();
    null_project_etag["project"]["etag"] = json!(null);
    assert!(
        serde_json::from_value::<ProjectSummary>(null_project_etag).is_err(),
        "null project.etag"
    );
    for field in ["recent_activity", "cluster"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<ProjectSummary>(value).is_err(),
            "null {field}"
        );
    }
    let mut null_quotas_etag = encoded.clone();
    null_quotas_etag["quotas"]["etag"] = json!(null);
    assert!(
        serde_json::from_value::<ProjectSummary>(null_quotas_etag).is_err(),
        "null quotas.etag"
    );

    // The nullable optionals accept an explicit null.
    let mut null_nullable = encoded.clone();
    null_nullable["recent_activity"][0]["via_token"] = json!(null);
    null_nullable["recent_activity"][0]["project_id"] = json!(null);
    null_nullable["recent_activity"][0]["resource_name"] = json!(null);
    null_nullable["cluster"]["leader"] = json!(null);
    assert!(serde_json::from_value::<ProjectSummary>(null_nullable).is_ok());
}

#[test]
fn cluster_status_optional_members_match_contract() {
    // A read-only cluster with a lost quorum (D-97) still renders its dashboard.
    let cluster = ClusterStatus {
        quorum: Quorum::Lost,
        voters_up: 1,
        voters: 3,
        leader: None,
        stand_ins: Some(vec![Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13".into(),
            name: "n2".into(),
        }]),
        nodes_up: 2,
        nodes: 4,
        down: Some(vec![DownNode {
            node: Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14".into(),
                name: "n3".into(),
            },
            since: "2026-12-19T08:00:00Z".into(),
        }]),
        status: ClusterHealth::ReadOnly,
        nephos_version: None,
        term: None,
    };
    let encoded = serde_json::to_value(&cluster).unwrap();
    assert_eq!(
        encoded,
        json!({
            "quorum": "lost",
            "voters_up": 1,
            "voters": 3,
            "stand_ins": [
                {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13", "name": "n2"}
            ],
            "nodes_up": 2,
            "nodes": 4,
            "down": [
                {
                    "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", "name": "n3"},
                    "since": "2026-12-19T08:00:00Z"
                }
            ],
            "status": "read_only"
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterStatus>(encoded.clone()).unwrap(),
        cluster
    );
    // down items require node and since.
    for field in ["node", "since"] {
        let mut missing = encoded.clone();
        missing["down"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterStatus>(missing).is_err(),
            "missing down.{field}"
        );
    }
    // leader is a nullable optional; the remaining optionals are not nullable.
    let mut null_leader = encoded.clone();
    null_leader["leader"] = json!(null);
    assert!(serde_json::from_value::<ClusterStatus>(null_leader).is_ok());
    for field in ["stand_ins", "down", "nephos_version", "term"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterStatus>(value).is_err(),
            "null {field}"
        );
    }
}

#[test]
fn get_project_summary_problem_responses_match_contract() {
    // Without a valid session the read is unauthorized (UNAUTHENTICATED); a
    // caller below the viewer role floor is forbidden (PERMISSION_DENIED);
    // a project that does not exist or is not visible to the caller is not
    // found (NOT_FOUND, T12); the read is rate limited (RATE_LIMITED).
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
    let mut not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    not_found.detail = Some("The project does not exist or is not visible to the caller.".into());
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
                "code": "NOT_FOUND",
                "detail": "The project does not exist or is not visible to the caller."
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
