//! Verify getClusterOverview request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/admin/cluster is the admin cluster overview (A1, M2.16), backed
// by one Strata ClusterService.GetStatus call. The operation declares no path
// parameters, no query parameters, no request headers and no request body,
// and its role floor is admin (x-min-role: admin). It declares no
// If-None-Match parameter and no 304 response, so there is no conditional
// request to mirror.
struct GetClusterOverviewRequest {
    method: Method,
    path: &'static str,
    body: Option<()>,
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

// ClusterOverview: status and capacity are required; pools, nodes and
// open_incidents are optional non-nullable arrays.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ClusterOverview {
    status: ClusterStatus,
    capacity: Capacity,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    pools: Option<Vec<StoragePool>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    nodes: Option<Vec<Node>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    open_incidents: Option<Vec<Incident>>,
}

// Capacity: the contract lists no required properties, so every counter is an
// optional non-nullable integer.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Capacity {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    millivcpu_allocated: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    millivcpu_limit: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ram_allocated_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ram_limit_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_promised_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_limit_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    public_ips_used: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    public_ips_total: Option<i64>,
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

// Ref: a reference to another resource, with its name for display. Both id
// and name are required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// StoragePool: id, node, name, size_bytes, used_bytes and state are required.
// warn_pct, block_pct and disk_overcommit are nullable optionals; the
// remaining members are optional non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct StoragePool {
    id: String,
    node: Ref,
    name: String,
    size_bytes: i64,
    used_bytes: i64,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    promised_bytes: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    usage: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    warn_pct: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    block_pct: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    effective_disk_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_limit_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    free_disk_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    effective_warn_pct: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    effective_block_pct: Option<i64>,
    state: PoolState,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    reported_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum PoolState {
    Healthy,
    Warning,
    Blocked,
    Unknown,
}

// Node: id, name, role, is_leader, health, cpu_threads, ram_mib and joined_at
// are required. down_since, stand_in_at, cpu_overcommit and strata_version are
// nullable optionals; the remaining members are optional non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Node {
    id: String,
    name: String,
    role: NodeRole,
    is_leader: bool,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    preferred_control: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    leader_rank: Option<i64>,
    health: NodeHealth,
    #[serde(skip_serializing_if = "Option::is_none")]
    down_since: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    stand_in_at: Option<String>,
    cpu_threads: i64,
    ram_mib: i64,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_device: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    additional_disk_devices: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cpu_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    effective_cpu_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    allocated: Option<NodeAllocated>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    certificate: Option<NodeCertificate>,
    #[serde(skip_serializing_if = "Option::is_none")]
    strata_version: Option<String>,
    joined_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum NodeRole {
    Voter,
    Learner,
    Compute,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum NodeHealth {
    Ready,
    Unreachable,
    Upgrading,
    Joining,
}

// The contract lists no required properties for allocated, so every counter
// is an optional non-nullable integer.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeAllocated {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    millivcpu: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    millivcpu_limit: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ram_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    ram_limit_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_limit_gib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    running_workloads: Option<i64>,
}

// The contract lists no required properties for certificate.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct NodeCertificate {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    serial: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    not_after: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    renews_at: Option<String>,
}

// Incident: id, kind, severity, message, status and raised_at are required.
// policy, project_id, resource, acknowledged_by, acknowledged_at, resolved_at
// and peak are nullable optionals.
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

// The resource an incident points at. resource itself is nullable; the
// contract lists no required properties for the object.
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

// The synthetic admin read: one cluster status, the capacity counters, a full
// and a minimal pool, node and incident row each. Every value is synthetic.
fn synthetic_overview() -> ClusterOverview {
    ClusterOverview {
        status: ClusterStatus {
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
            nephos_version: Some("0.2.0".into()),
            term: Some(7),
        },
        capacity: Capacity {
            millivcpu_allocated: Some(6000),
            millivcpu_limit: Some(12000),
            ram_allocated_mib: Some(8192),
            ram_limit_mib: Some(16384),
            disk_promised_gib: Some(400),
            disk_limit_gib: Some(800),
            public_ips_used: Some(2),
            public_ips_total: Some(8),
        },
        pools: Some(vec![
            StoragePool {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20".into(),
                node: Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12".into(),
                    name: "n1".into(),
                },
                name: "pool-n1".into(),
                size_bytes: 2_000_000_000_000,
                used_bytes: 500_000_000_000,
                promised_bytes: Some(600_000_000_000),
                usage: Some(0.25),
                warn_pct: Some(80),
                block_pct: Some(95),
                disk_overcommit: Some(2.0),
                effective_disk_overcommit: Some(2.0),
                disk_limit_gib: Some(3725),
                free_disk_gib: Some(1500),
                effective_warn_pct: Some(80),
                effective_block_pct: Some(95),
                state: PoolState::Healthy,
                reported_at: Some("2026-12-19T08:22:00Z".into()),
                etag: Some("\"pool-v1\"".into()),
            },
            // The minimal pool carries only the required fields.
            StoragePool {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21".into(),
                node: Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13".into(),
                    name: "n2".into(),
                },
                name: "pool-n2".into(),
                size_bytes: 1_000_000_000_000,
                used_bytes: 0,
                promised_bytes: None,
                usage: None,
                warn_pct: None,
                block_pct: None,
                disk_overcommit: None,
                effective_disk_overcommit: None,
                disk_limit_gib: None,
                free_disk_gib: None,
                effective_warn_pct: None,
                effective_block_pct: None,
                state: PoolState::Unknown,
                reported_at: None,
                etag: None,
            },
        ]),
        nodes: Some(vec![
            Node {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12".into(),
                name: "n1".into(),
                role: NodeRole::Voter,
                is_leader: true,
                preferred_control: Some(true),
                leader_rank: Some(0),
                health: NodeHealth::Ready,
                down_since: None,
                stand_in_at: None,
                cpu_threads: 16,
                ram_mib: 65536,
                disk_device: Some("/dev/nvme0n1p3".into()),
                additional_disk_devices: Some(vec!["/dev/nvme1n1".into()]),
                cpu_overcommit: Some(1.5),
                effective_cpu_overcommit: Some(1.5),
                allocated: Some(NodeAllocated {
                    millivcpu: Some(6000),
                    millivcpu_limit: Some(23000),
                    ram_mib: Some(8192),
                    ram_limit_mib: Some(60000),
                    disk_gib: Some(400),
                    disk_limit_gib: Some(750),
                    running_workloads: Some(5),
                }),
                certificate: Some(NodeCertificate {
                    serial: Some("03".into()),
                    not_after: Some("2027-06-19T08:22:00Z".into()),
                    renews_at: Some("2027-03-19T08:22:00Z".into()),
                }),
                strata_version: Some("0.2.0".into()),
                joined_at: "2026-12-01T08:00:00Z".into(),
                etag: Some("\"node-v1\"".into()),
            },
            // The minimal node carries only the required fields plus one
            // nullable member.
            Node {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13".into(),
                name: "n2".into(),
                role: NodeRole::Compute,
                is_leader: false,
                preferred_control: None,
                leader_rank: None,
                health: NodeHealth::Unreachable,
                down_since: Some("2026-12-19T08:00:00Z".into()),
                stand_in_at: None,
                cpu_threads: 8,
                ram_mib: 32768,
                disk_device: None,
                additional_disk_devices: None,
                cpu_overcommit: None,
                effective_cpu_overcommit: None,
                allocated: None,
                certificate: None,
                strata_version: None,
                joined_at: "2026-12-02T08:00:00Z".into(),
                etag: None,
            },
        ]),
        open_incidents: Some(vec![
            Incident {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b30".into(),
                kind: "node_down".into(),
                severity: IncidentSeverity::Critical,
                policy: None,
                project_id: None,
                resource: Some(IncidentResource {
                    resource_type: Some("node".into()),
                    id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13".into()),
                    name: Some("n2".into()),
                }),
                message: "Node n2 has been unreachable since 08:00".into(),
                status: IncidentStatus::Open,
                raised_at: "2026-12-19T08:05:00Z".into(),
                acknowledged_by: None,
                acknowledged_at: None,
                resolved_at: None,
                peak: Some(2.5),
            },
            // The minimal incident carries only the required fields plus the
            // acknowledgement members.
            Incident {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b31".into(),
                kind: "policy".into(),
                severity: IncidentSeverity::Warning,
                policy: Some(Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b40".into(),
                    name: "synthetic-policy".into(),
                }),
                project_id: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
                resource: None,
                message: "Quota policy raised a warning".into(),
                status: IncidentStatus::Acknowledged,
                raised_at: "2026-12-19T08:10:00Z".into(),
                acknowledged_by: Some(Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                    name: "synthetic-user".into(),
                }),
                acknowledged_at: Some("2026-12-19T08:12:00Z".into()),
                resolved_at: None,
                peak: None,
            },
        ]),
    }
}

#[test]
fn get_cluster_overview_request_matches_contract() {
    let request = GetClusterOverviewRequest {
        method: Method::GET,
        path: "/api/v1/admin/cluster",
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/cluster");
    assert!(request.body.is_none());
    // The path sits under the /api/v1 server prefix and ends at the
    // /admin/cluster template. The operation declares no parameters, so the
    // typed request carries no path parameters, headers or body.
}

#[test]
fn get_cluster_overview_success_response_matches_contract() {
    // 200 returns the whole admin cluster overview (A1, M2.16) in one read.
    let fixture = synthetic_overview();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "status": {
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
                "nephos_version": "0.2.0",
                "term": 7
            },
            "capacity": {
                "millivcpu_allocated": 6000,
                "millivcpu_limit": 12000,
                "ram_allocated_mib": 8192,
                "ram_limit_mib": 16384,
                "disk_promised_gib": 400,
                "disk_limit_gib": 800,
                "public_ips_used": 2,
                "public_ips_total": 8
            },
            "pools": [
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20",
                    "node": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12",
                        "name": "n1"
                    },
                    "name": "pool-n1",
                    "size_bytes": 2000000000000i64,
                    "used_bytes": 500000000000i64,
                    "promised_bytes": 600000000000i64,
                    "usage": 0.25,
                    "warn_pct": 80,
                    "block_pct": 95,
                    "disk_overcommit": 2.0,
                    "effective_disk_overcommit": 2.0,
                    "disk_limit_gib": 3725,
                    "free_disk_gib": 1500,
                    "effective_warn_pct": 80,
                    "effective_block_pct": 95,
                    "state": "healthy",
                    "reported_at": "2026-12-19T08:22:00Z",
                    "etag": "\"pool-v1\""
                },
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21",
                    "node": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13",
                        "name": "n2"
                    },
                    "name": "pool-n2",
                    "size_bytes": 1000000000000i64,
                    "used_bytes": 0,
                    "state": "unknown"
                }
            ],
            "nodes": [
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12",
                    "name": "n1",
                    "role": "voter",
                    "is_leader": true,
                    "preferred_control": true,
                    "leader_rank": 0,
                    "health": "ready",
                    "cpu_threads": 16,
                    "ram_mib": 65536,
                    "disk_device": "/dev/nvme0n1p3",
                    "additional_disk_devices": ["/dev/nvme1n1"],
                    "cpu_overcommit": 1.5,
                    "effective_cpu_overcommit": 1.5,
                    "allocated": {
                        "millivcpu": 6000,
                        "millivcpu_limit": 23000,
                        "ram_mib": 8192,
                        "ram_limit_mib": 60000,
                        "disk_gib": 400,
                        "disk_limit_gib": 750,
                        "running_workloads": 5
                    },
                    "certificate": {
                        "serial": "03",
                        "not_after": "2027-06-19T08:22:00Z",
                        "renews_at": "2027-03-19T08:22:00Z"
                    },
                    "strata_version": "0.2.0",
                    "joined_at": "2026-12-01T08:00:00Z",
                    "etag": "\"node-v1\""
                },
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13",
                    "name": "n2",
                    "role": "compute",
                    "is_leader": false,
                    "health": "unreachable",
                    "down_since": "2026-12-19T08:00:00Z",
                    "cpu_threads": 8,
                    "ram_mib": 32768,
                    "joined_at": "2026-12-02T08:00:00Z"
                }
            ],
            "open_incidents": [
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b30",
                    "kind": "node_down",
                    "severity": "critical",
                    "resource": {
                        "type": "node",
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13",
                        "name": "n2"
                    },
                    "message": "Node n2 has been unreachable since 08:00",
                    "status": "open",
                    "raised_at": "2026-12-19T08:05:00Z",
                    "peak": 2.5
                },
                {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b31",
                    "kind": "policy",
                    "severity": "warning",
                    "policy": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b40",
                        "name": "synthetic-policy"
                    },
                    "project_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                    "message": "Quota policy raised a warning",
                    "status": "acknowledged",
                    "raised_at": "2026-12-19T08:10:00Z",
                    "acknowledged_by": {
                        "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                        "name": "synthetic-user"
                    },
                    "acknowledged_at": "2026-12-19T08:12:00Z"
                }
            ]
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterOverview>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

    // Required fields: status and capacity at the top level.
    for field in ["status", "capacity"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterOverview>(missing).is_err(),
            "missing {field}"
        );
    }
    // Required fields of the nested cluster status.
    for field in [
        "quorum",
        "voters_up",
        "voters",
        "nodes_up",
        "nodes",
        "status",
    ] {
        let mut missing = encoded.clone();
        missing["status"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterOverview>(missing).is_err(),
            "missing status.{field}"
        );
    }
    // Required fields of each pool, node and incident row.
    for field in ["id", "node", "name", "size_bytes", "used_bytes", "state"] {
        let mut missing = encoded.clone();
        missing["pools"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterOverview>(missing).is_err(),
            "missing pool {field}"
        );
    }
    for field in [
        "id",
        "name",
        "role",
        "is_leader",
        "health",
        "cpu_threads",
        "ram_mib",
        "joined_at",
    ] {
        let mut missing = encoded.clone();
        missing["nodes"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterOverview>(missing).is_err(),
            "missing node {field}"
        );
    }
    for field in ["id", "kind", "severity", "message", "status", "raised_at"] {
        let mut missing = encoded.clone();
        missing["open_incidents"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ClusterOverview>(missing).is_err(),
            "missing incident {field}"
        );
    }

    // Wrong types at the top level are rejected.
    for (field, invalid) in [
        ("status", json!(42)),
        ("capacity", json!("full")),
        ("pools", json!({})),
        ("nodes", json!(42)),
        ("open_incidents", json!(true)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid {field}"
        );
    }
    // The capacity object has no required fields, but every counter must be
    // an integer when present.
    for field in [
        "millivcpu_allocated",
        "millivcpu_limit",
        "ram_allocated_mib",
        "ram_limit_mib",
        "disk_promised_gib",
        "disk_limit_gib",
        "public_ips_used",
        "public_ips_total",
    ] {
        let mut value = encoded.clone();
        value["capacity"][field] = json!("6000");
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid capacity.{field}"
        );
    }
    // Wrong types and unknown enum values in the nested members.
    for (field, invalid) in [
        ("quorum", json!("split")),
        ("status", json!("ok")),
        ("voters_up", json!("3")),
        ("nephos_version", json!(42)),
        ("term", json!("7")),
    ] {
        let mut value = encoded.clone();
        value["status"][field] = invalid;
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid status.{field}"
        );
    }
    for (field, invalid) in [
        ("state", json!("broken")),
        ("size_bytes", json!("2000000000000")),
        ("usage", json!("0.25")),
        ("warn_pct", json!("80")),
        ("node", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["pools"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid pool {field}"
        );
    }
    for (field, invalid) in [
        ("role", json!("control")),
        ("health", json!("ok")),
        ("is_leader", json!("true")),
        ("cpu_threads", json!("16")),
        ("cpu_overcommit", json!("1.5")),
        ("allocated", json!(42)),
        ("certificate", json!("03")),
    ] {
        let mut value = encoded.clone();
        value["nodes"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid node {field}"
        );
    }
    for (field, invalid) in [
        ("severity", json!("fatal")),
        ("status", json!("closed")),
        ("peak", json!("2.5")),
        ("resource", json!(42)),
        ("policy", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["open_incidents"][0][field] = invalid;
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "invalid incident {field}"
        );
    }

    // Only status and capacity are required; the arrays may be omitted and
    // capacity may be an empty object.
    let minimal = ClusterOverview {
        status: ClusterStatus {
            quorum: Quorum::Holds,
            voters_up: 3,
            voters: 3,
            leader: None,
            stand_ins: None,
            nodes_up: 3,
            nodes: 3,
            down: None,
            status: ClusterHealth::Healthy,
            nephos_version: None,
            term: None,
        },
        capacity: Capacity {
            millivcpu_allocated: None,
            millivcpu_limit: None,
            ram_allocated_mib: None,
            ram_limit_mib: None,
            disk_promised_gib: None,
            disk_limit_gib: None,
            public_ips_used: None,
            public_ips_total: None,
        },
        pools: None,
        nodes: None,
        open_incidents: None,
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "status": {
                "quorum": "holds",
                "voters_up": 3,
                "voters": 3,
                "nodes_up": 3,
                "nodes": 3,
                "status": "healthy"
            },
            "capacity": {}
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterOverview>(minimal_encoded.clone()).unwrap(),
        minimal
    );

    // The optional non-nullable members reject an explicit null.
    for field in ["pools", "nodes", "open_incidents"] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "null {field}"
        );
    }
    for field in [
        "millivcpu_allocated",
        "millivcpu_limit",
        "ram_allocated_mib",
        "ram_limit_mib",
        "disk_promised_gib",
        "disk_limit_gib",
        "public_ips_used",
        "public_ips_total",
    ] {
        let mut value = encoded.clone();
        value["capacity"][field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "null capacity.{field}"
        );
    }
    for field in ["stand_ins", "down", "nephos_version", "term"] {
        let mut value = encoded.clone();
        value["status"][field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "null status.{field}"
        );
    }
    for field in [
        "promised_bytes",
        "usage",
        "effective_disk_overcommit",
        "disk_limit_gib",
        "free_disk_gib",
        "effective_warn_pct",
        "effective_block_pct",
        "reported_at",
        "etag",
    ] {
        let mut value = encoded.clone();
        value["pools"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "null pool {field}"
        );
    }
    for field in [
        "preferred_control",
        "leader_rank",
        "disk_device",
        "additional_disk_devices",
        "effective_cpu_overcommit",
        "allocated",
        "certificate",
        "etag",
    ] {
        let mut value = encoded.clone();
        value["nodes"][0][field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterOverview>(value).is_err(),
            "null node {field}"
        );
    }

    // The nullable optionals accept an explicit null.
    let mut null_nullable = encoded.clone();
    null_nullable["status"]["leader"] = json!(null);
    null_nullable["pools"][0]["warn_pct"] = json!(null);
    null_nullable["pools"][0]["block_pct"] = json!(null);
    null_nullable["pools"][0]["disk_overcommit"] = json!(null);
    null_nullable["nodes"][1]["down_since"] = json!(null);
    null_nullable["nodes"][1]["stand_in_at"] = json!(null);
    null_nullable["nodes"][1]["cpu_overcommit"] = json!(null);
    null_nullable["nodes"][1]["strata_version"] = json!(null);
    null_nullable["open_incidents"][0]["policy"] = json!(null);
    null_nullable["open_incidents"][0]["project_id"] = json!(null);
    null_nullable["open_incidents"][0]["resource"] = json!(null);
    null_nullable["open_incidents"][0]["acknowledged_by"] = json!(null);
    null_nullable["open_incidents"][0]["acknowledged_at"] = json!(null);
    null_nullable["open_incidents"][0]["resolved_at"] = json!(null);
    null_nullable["open_incidents"][0]["peak"] = json!(null);
    assert!(serde_json::from_value::<ClusterOverview>(null_nullable).is_ok());
}

#[test]
fn degraded_cluster_status_members_match_contract() {
    // A degraded cluster (D-97) still renders its overview, with the
    // stand-ins (D-59) and the down nodes it carries.
    let status = ClusterStatus {
        quorum: Quorum::Holds,
        voters_up: 2,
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
                name: "n4".into(),
            },
            since: "2026-12-19T08:00:00Z".into(),
        }]),
        status: ClusterHealth::Degraded,
        nephos_version: None,
        term: None,
    };
    let encoded = serde_json::to_value(&status).unwrap();
    assert_eq!(
        encoded,
        json!({
            "quorum": "holds",
            "voters_up": 2,
            "voters": 3,
            "stand_ins": [
                {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13", "name": "n2"}
            ],
            "nodes_up": 2,
            "nodes": 4,
            "down": [
                {
                    "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", "name": "n4"},
                    "since": "2026-12-19T08:00:00Z"
                }
            ],
            "status": "degraded"
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterStatus>(encoded.clone()).unwrap(),
        status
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
fn get_cluster_overview_problem_responses_match_contract() {
    // Without a valid session the read is unauthorized (UNAUTHENTICATED); an
    // account below the admin role floor is forbidden (PERMISSION_DENIED,
    // T11); the overview is not found (NOT_FOUND, T12); the read is rate
    // limited (RATE_LIMITED).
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
    not_found.detail =
        Some("The cluster overview does not exist or is not visible to the caller.".into());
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
                "detail": "The cluster overview does not exist or is not visible to the caller."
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
