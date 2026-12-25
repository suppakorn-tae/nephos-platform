//! Verify getClusterStatus request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /api/v1/cluster/status reports quorum, leader and nodes up in one read
// (the top-bar pill, T17, G6). It carries no path parameters, no query
// parameters and no request body; its role floor is self (x-min-role: self),
// so any authenticated caller may read it and an anonymous one is refused.
// The operation declares no headers and no 304 response: unlike
// getClusterConfig it has no If-None-Match parameter, so this read always
// answers 200 or an error.
struct GetClusterStatusRequest {
    method: Method,
    path: &'static str,
    headers: GetClusterStatusHeaders,
    body: Option<()>,
}

// The contract declares no headers for getClusterStatus, so the header mirror
// is an empty object; authentication comes from the global session cookie.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetClusterStatusHeaders {}

// An optional header that is not nullable: omitting it is fine, an explicit
// null is rejected.
fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// A reference to another resource, with its name for display (Ref): both id
// and name are required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// ClusterStatus: quorum, voters_up, voters, nodes_up, nodes and status are
// required. leader is a nullable optional (null while no leader is known);
// stand_ins, down, nephos_version and term are optional non-nullable members.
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

// quorum: holds or lost; lost means read-only and writes return
// 503 CLUSTER_READ_ONLY (D-97).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Quorum {
    Holds,
    Lost,
}

// status: healthy, degraded or read_only.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ClusterHealth {
    Healthy,
    Degraded,
    ReadOnly,
}

// A node that is down: node and since are both required; since is an
// RFC 3339 UTC instant (D-111).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DownNode {
    node: Ref,
    since: String,
}

// The synthetic healthy-quorum read: a degraded cluster with a leader, one
// stand-in, one down node and the version and term of the leader. Every value
// is synthetic.
fn synthetic_cluster_status() -> ClusterStatus {
    ClusterStatus {
        quorum: Quorum::Holds,
        voters_up: 3,
        voters: 3,
        leader: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12".into(),
            name: "n1".into(),
        }),
        stand_ins: Some(vec![Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13".into(),
            name: "n2".into(),
        }]),
        nodes_up: 2,
        nodes: 3,
        down: Some(vec![DownNode {
            node: Ref {
                id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14".into(),
                name: "n3".into(),
            },
            since: "2026-12-26T05:00:00Z".into(),
        }]),
        status: ClusterHealth::Degraded,
        nephos_version: Some("0.2.0".into()),
        term: Some(7),
    }
}

#[test]
fn get_cluster_status_request_matches_contract() {
    let request = GetClusterStatusRequest {
        method: Method::GET,
        path: "/api/v1/cluster/status",
        headers: GetClusterStatusHeaders {},
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/cluster/status");
    assert!(request.body.is_none());
    // The contract declares no headers for this operation, so the header
    // mirror round-trips as an empty object.
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({}));
    assert_eq!(
        serde_json::from_value::<GetClusterStatusHeaders>(headers).unwrap(),
        request.headers
    );
    // No 304 is declared: the operation has no If-None-Match parameter, so
    // there is no conditional-request header to mirror and no Not Modified
    // response to fixture.
}

#[test]
fn get_cluster_status_success_response_matches_contract() {
    // 200 returns the ClusterStatus schema (D-97) with every member the
    // top-bar pill and cluster views read.
    let fixture = synthetic_cluster_status();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "quorum": "holds",
            "voters_up": 3,
            "voters": 3,
            "leader": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12",
                "name": "n1"
            },
            "stand_ins": [
                {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13", "name": "n2"}
            ],
            "nodes_up": 2,
            "nodes": 3,
            "down": [
                {
                    "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", "name": "n3"},
                    "since": "2026-12-26T05:00:00Z"
                }
            ],
            "status": "degraded",
            "nephos_version": "0.2.0",
            "term": 7
        })
    );
    // JSON round-trip.
    assert_eq!(
        serde_json::from_value::<ClusterStatus>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

    // Required fields: quorum, voters_up, voters, nodes_up, nodes and status.
    for field in [
        "quorum",
        "voters_up",
        "voters",
        "nodes_up",
        "nodes",
        "status",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterStatus>(missing).is_err(),
            "missing {field}"
        );
    }
    // A present leader is a Ref and requires id and name.
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["leader"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterStatus>(missing).is_err(),
            "missing leader.{field}"
        );
    }
    // down items require node and since.
    for field in ["node", "since"] {
        let mut missing = encoded.clone();
        missing["down"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterStatus>(missing).is_err(),
            "missing down.{field}"
        );
    }
    for field in ["id", "name"] {
        let mut missing = encoded.clone();
        missing["down"][0]["node"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<ClusterStatus>(missing).is_err(),
            "missing down.node.{field}"
        );
    }

    // Wrong types and unknown enum values are rejected.
    for (field, invalid) in [
        ("quorum", json!("split")),
        ("status", json!("ok")),
        ("voters_up", json!("3")),
        ("voters", json!(false)),
        ("nodes_up", json!("2")),
        ("nodes", json!(3.5)),
        ("leader", json!(42)),
        ("stand_ins", json!({})),
        ("down", json!({})),
        ("nephos_version", json!(42)),
        ("term", json!("7")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ClusterStatus>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut invalid_since = encoded.clone();
    invalid_since["down"][0]["since"] = json!(42);
    assert!(
        serde_json::from_value::<ClusterStatus>(invalid_since).is_err(),
        "invalid down.since"
    );

    // Only the six required members are mandatory; every other member may be
    // omitted, and the minimal read still round-trips.
    let minimal = ClusterStatus {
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
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "quorum": "holds",
            "voters_up": 3,
            "voters": 3,
            "nodes_up": 3,
            "nodes": 3,
            "status": "healthy"
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterStatus>(minimal_encoded.clone()).unwrap(),
        minimal
    );
    // leader is a nullable optional: an explicit null is accepted.
    let mut null_leader = minimal_encoded.clone();
    null_leader["leader"] = json!(null);
    assert!(serde_json::from_value::<ClusterStatus>(null_leader).is_ok());
}

#[test]
fn cluster_status_lost_quorum_members_match_contract() {
    // A cluster that lost quorum (D-97) is read-only: the read still answers
    // 200 with quorum lost, no leader and the down nodes listed.
    let cluster = ClusterStatus {
        quorum: Quorum::Lost,
        voters_up: 1,
        voters: 3,
        leader: None,
        stand_ins: Some(vec![Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b15".into(),
            name: "n4".into(),
        }]),
        nodes_up: 1,
        nodes: 4,
        down: Some(vec![
            DownNode {
                node: Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14".into(),
                    name: "n3".into(),
                },
                since: "2026-12-26T04:40:00Z".into(),
            },
            DownNode {
                node: Ref {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b16".into(),
                    name: "n5".into(),
                },
                since: "2026-12-26T04:55:00Z".into(),
            },
        ]),
        status: ClusterHealth::ReadOnly,
        nephos_version: Some("0.2.0".into()),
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
                {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b15", "name": "n4"}
            ],
            "nodes_up": 1,
            "nodes": 4,
            "down": [
                {
                    "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", "name": "n3"},
                    "since": "2026-12-26T04:40:00Z"
                },
                {
                    "node": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b16", "name": "n5"},
                    "since": "2026-12-26T04:55:00Z"
                }
            ],
            "status": "read_only",
            "nephos_version": "0.2.0"
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterStatus>(encoded.clone()).unwrap(),
        cluster
    );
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
fn get_cluster_status_problem_responses_match_contract() {
    // Without a valid session the read is unauthorized (UNAUTHENTICATED or
    // SESSION_EXPIRED); the role floor is self, so a caller below it is
    // forbidden (PERMISSION_DENIED, T11); the operation declares 404
    // (NOT_FOUND, T12) and 429 (RATE_LIMITED, with Retry-After); 400
    // INVALID_ARGUMENT and the default 500/504 shape are declared too, but
    // this read takes no input, so the fixtures cover the four the task
    // declares.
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
        // JSON round-trip.
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );

        // Problem required fields: type, title, status and code.
        for field in ["type", "title", "status", "code"] {
            let mut missing = encoded.clone();
            missing.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Problem>(missing).is_err(),
                "missing {field}"
            );
        }
        // Invalid types are rejected.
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
