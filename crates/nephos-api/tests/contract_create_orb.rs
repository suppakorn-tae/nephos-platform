//! Verify createOrb request and success response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::Violation;
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const IMAGE: &str = "0195fa62-4820-7000-8000-000000000002";
const SIZE: &str = "0195fa62-4820-7000-8000-000000000003";
const KEY: &str = "0195fa62-4820-7000-8000-000000000004";
const ORB: &str = "0195fa62-4820-7000-8000-000000000005";
const JOB: &str = "0195fa62-4820-7000-8000-000000000006";
const NODE: &str = "0195fa62-4820-7000-8000-000000000007";

const PUBLIC_KEY: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8g fixture";
const ORB_CREATE_REQUIRED: &[&str] = &["image_id", "size", "ssh"];
const CREATE_RESULT_REQUIRED: &[&str] = &["operation", "resource"];
const PLACEMENT_CHECK_REQUIRED: &[&str] = &["fits", "violations", "candidate_nodes"];

struct Request {
    method: Method,
    path: Path,
    headers: Headers,
    query: Query,
    body: OrbCreate,
}

#[derive(Debug, Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

fn uuid<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let value = String::deserialize(d)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups
            .iter()
            .zip([8, 4, 4, 4, 12])
            .all(|(group, len)| group.len() == len && group.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(D::Error::custom("expected UUID"));
    }
    Ok(value)
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(d)?;
    if key.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

fn whole_vcpus<'de, D: Deserializer<'de>>(d: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(d)?;
    // SizeChoice imposes the tighter upper bound. OrbSizeChoice adds the multiple.
    if !(1..=256_000).contains(&value) || !value.is_multiple_of(1_000) {
        return Err(D::Error::custom("expected 1 to 256 whole vCPUs"));
    }
    Ok(value)
}

fn ram_mib<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    let value = i64::deserialize(d)?;
    if value < 128 {
        return Err(D::Error::custom("ram_mib must be at least 128"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, Serialize)]
struct Path {
    project: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct Headers {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Query {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    validate_only: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(untagged, deny_unknown_fields)]
enum OrbSizeChoice {
    Catalog {
        size_id: Uuid,
    },
    Custom {
        #[serde(deserialize_with = "whole_vcpus")]
        millivcpu: u32,
        #[serde(deserialize_with = "ram_mib")]
        ram_mib: i64,
    },
}

#[derive(Debug, Deserialize, Serialize)]
struct OrbCreate {
    image_id: Uuid,
    size: OrbSizeChoice,
    #[serde(deserialize_with = "ssh_access")]
    ssh: OrbSshAccess,
    #[serde(flatten, deserialize_with = "orb_create_options")]
    options: Map<String, Value>,
}

// Preserve optional fields covered by the OpenAPI validator while rejecting retired fields.
fn orb_create_options<'de, D: Deserializer<'de>>(d: D) -> Result<Map<String, Value>, D::Error> {
    const ALLOWED: &[&str] = &[
        "name",
        "labels",
        "root_disk_gib",
        "full_clone",
        "node_id",
        "device_id",
        "network",
        "recipes",
        "data_volumes",
        "user_data",
    ];
    let options = Map::<String, Value>::deserialize(d)?;
    if let Some(field) = options
        .keys()
        .find(|field| !ALLOWED.contains(&field.as_str()))
    {
        return Err(D::Error::unknown_field(field, ALLOWED));
    }
    Ok(options)
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct OrbSshAccess {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    key_ids: Option<Vec<Uuid>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    generate: Option<bool>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pasted_keys: Option<Vec<String>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    password: Option<String>,
}

fn ssh_access<'de, D: Deserializer<'de>>(d: D) -> Result<OrbSshAccess, D::Error> {
    let access = OrbSshAccess::deserialize(d)?;
    let pasted_keys = access.pasted_keys.as_deref().unwrap_or_default();
    if pasted_keys.iter().any(|key| !public_key_line(key)) {
        return Err(D::Error::custom("expected OpenSSH public key lines"));
    }
    let invalid_password = access
        .password
        .as_ref()
        .is_some_and(|password| password.chars().count() < 8 || password.trim().is_empty());
    if invalid_password {
        return Err(D::Error::custom(
            "expected a nonblank SSH password of at least eight characters",
        ));
    }
    if access.key_ids.as_ref().is_none_or(Vec::is_empty)
        && access.generate != Some(true)
        && pasted_keys.is_empty()
        && access.password.is_none()
    {
        return Err(D::Error::custom("expected at least one SSH credential"));
    }
    Ok(access)
}

// Check the fixture's wire syntax. The provisioning handler must validate the decoded key.
fn public_key_line(key: &str) -> bool {
    let mut fields = key.split([' ', '\t']).filter(|field| !field.is_empty());
    !key.starts_with(char::is_whitespace)
        && !key.contains(['\r', '\n'])
        && matches!(
            fields.next(),
            Some(
                "ssh-ed25519"
                    | "ssh-rsa"
                    | "ecdsa-sha2-nistp256"
                    | "ecdsa-sha2-nistp384"
                    | "ecdsa-sha2-nistp521"
                    | "sk-ssh-ed25519@openssh.com"
                    | "sk-ecdsa-sha2-nistp256@openssh.com"
            )
        )
        && fields.next().is_some_and(|encoded| {
            let data = encoded.trim_end_matches('=');
            !data.is_empty()
                && encoded.len().is_multiple_of(4)
                && data
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/'))
                && match encoded.len() - data.len() {
                    0 => true,
                    1 => data
                        .as_bytes()
                        .last()
                        .is_some_and(|byte| b"AEIMQUYcgkosw048".contains(byte)),
                    2 => data
                        .as_bytes()
                        .last()
                        .is_some_and(|byte| b"AQgw".contains(byte)),
                    _ => false,
                }
        })
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationTarget {
    #[serde(rename = "type")]
    kind: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Deserialize, Serialize)]
struct Actor {
    name: String,
    kind: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: OperationTarget,
    steps: Vec<Map<String, Value>>,
    created_by: Actor,
    created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct CreateResult {
    operation: Operation,
    resource: Map<String, Value>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    generated_private_key: Option<Option<String>>,
}

#[derive(Debug, Deserialize, Serialize)]
struct NodeFit {
    node: ResourceRef,
    up: bool,
    fits: bool,
}

#[derive(Debug, Deserialize, Serialize)]
struct PlacementCheck {
    fits: bool,
    violations: Vec<Violation>,
    candidate_nodes: Vec<NodeFit>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    chosen_node: Option<Option<ResourceRef>>,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), wire);
    fixture
}

fn reject_missing<T: DeserializeOwned>(wire: &Value, required: &[&str]) {
    for field in required {
        let mut missing = wire.clone();
        assert!(missing.as_object_mut().unwrap().remove(*field).is_some());
        assert!(
            serde_json::from_value::<T>(missing).is_err(),
            "missing {field}"
        );
    }
}

#[test]
fn request_matches_contract() {
    let request = Request {
        method: Method::POST,
        path: round_trip(json!({"project": PROJECT})),
        headers: round_trip(json!({"Idempotency-Key": KEY})),
        query: round_trip(json!({"validate_only": true})),
        body: round_trip(json!({
            "image_id": IMAGE,
            "size": {"millivcpu": 2000, "ram_mib": 4096},
            "ssh": {"key_ids": [KEY]}
        })),
    };

    assert_eq!(request.method, Method::POST);
    assert_eq!(
        format!("/api/v1/projects/{}/orbs", request.path.project.0),
        format!("/api/v1/projects/{PROJECT}/orbs")
    );
    assert_eq!(request.headers.idempotency_key.as_deref(), Some(KEY));
    assert_eq!(request.query.validate_only, Some(true));
    assert_eq!(request.body.image_id.0, IMAGE);

    assert!(round_trip::<Headers>(json!({})).idempotency_key.is_none());
    assert!(round_trip::<Query>(json!({})).validate_only.is_none());
    round_trip::<Query>(json!({"validate_only": false}));
    round_trip::<OrbCreate>(json!({
        "name": "synthetic-orb", "image_id": IMAGE, "size": {"size_id": SIZE},
        "ssh": {"generate": true}
    }));
    for ssh in [
        json!({"key_ids": [KEY]}),
        json!({"generate": true}),
        json!({"pasted_keys": [PUBLIC_KEY]}),
        json!({"password": "synthetic-password"}),
        json!({"key_ids": [KEY], "password": "synthetic-password"}),
    ] {
        round_trip::<OrbCreate>(json!({"image_id": IMAGE, "size": {"size_id": SIZE}, "ssh": ssh}));
    }
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<Path>(&json!({"project": PROJECT}), &["project"]);
    assert!(serde_json::from_value::<Path>(json!({"project": "bad"})).is_err());

    let body = json!({"image_id": IMAGE, "size": {"size_id": SIZE}, "ssh": {"generate": true}});
    reject_missing::<OrbCreate>(&body, ORB_CREATE_REQUIRED);
    assert!(
        serde_json::from_value::<OrbCreate>(json!({
            "image_id": "bad", "size": body["size"], "ssh": body["ssh"]
        }))
        .is_err()
    );
    for size in [
        json!({"size_id": "bad"}),
        json!({"millivcpu": 2000}),
        json!({"ram_mib": 4096}),
        json!({"size_id": SIZE, "millivcpu": 2000, "ram_mib": 4096}),
        json!({"millivcpu": 1500, "ram_mib": 4096}),
        json!({"millivcpu": 257000, "ram_mib": 4096}),
        json!({"millivcpu": 2000, "ram_mib": 127}),
    ] {
        let invalid = json!({"image_id": IMAGE, "size": size, "ssh": body["ssh"]});
        assert!(
            serde_json::from_value::<OrbCreate>(invalid.clone()).is_err(),
            "{invalid}"
        );
    }

    for ssh in [
        json!(null),
        json!({}),
        json!({"generate": false, "key_ids": [], "pasted_keys": []}),
        json!({"key_ids": ["not-a-uuid"]}),
        json!({"pasted_keys": [" "]}),
        json!({"pasted_keys": ["ssh-ed25519 $$$"]}),
        json!({"pasted_keys": ["ssh-ed25519 A"]}),
        json!({"password": "short"}),
        json!({"generate": true, "password": "        "}),
        json!({"generate": true, "password": null}),
    ] {
        let mut invalid = body.clone();
        invalid["ssh"] = ssh;
        assert!(serde_json::from_value::<OrbCreate>(invalid).is_err());
    }
    let mut retired = body;
    retired["console_password"] = json!("synthetic-password");
    assert!(serde_json::from_value::<OrbCreate>(retired).is_err());

    round_trip::<Headers>(json!({"Idempotency-Key": "x".repeat(255)}));
    for value in [json!(null), json!("x".repeat(256))] {
        assert!(serde_json::from_value::<Headers>(json!({"Idempotency-Key": value})).is_err());
    }
    for value in [json!(null), json!("true")] {
        assert!(serde_json::from_value::<Query>(json!({"validate_only": value})).is_err());
    }
}

#[test]
fn accepted_response_matches_create_result() {
    let response = json!({
        "operation": {
            "id": JOB,
            "kind": "orb.create",
            "state": "queued",
            "target": {"type": "orb", "id": ORB},
            "steps": [],
            "created_by": {"name": "fixture-member", "kind": "account"},
            "created_at": "2026-01-01T00:00:00Z"
        },
        "resource": {"id": ORB, "name": "fixture-orb"}
    });
    round_trip::<CreateResult>(response.clone());
    reject_missing::<CreateResult>(&response, CREATE_RESULT_REQUIRED);
    reject_missing::<Operation>(
        &response["operation"],
        &[
            "id",
            "kind",
            "state",
            "target",
            "steps",
            "created_by",
            "created_at",
        ],
    );

    let mut nullable = response;
    nullable["generated_private_key"] = Value::Null;
    round_trip::<CreateResult>(nullable);
}

#[test]
fn validate_only_response_matches_placement_check() {
    let node = json!({"id": NODE, "name": "fixture-node"});
    let response = json!({
        "fits": true,
        "violations": [],
        "candidate_nodes": [{"node": node, "up": true, "fits": true}],
        "chosen_node": node
    });
    round_trip::<PlacementCheck>(response.clone());
    reject_missing::<PlacementCheck>(&response, PLACEMENT_CHECK_REQUIRED);
    reject_missing::<NodeFit>(&response["candidate_nodes"][0], &["node", "up", "fits"]);
    round_trip::<PlacementCheck>(json!({
        "fits": false,
        "violations": [{"code": "NO_CAPACITY", "message": "Insufficient capacity"}],
        "candidate_nodes": [],
        "chosen_node": null
    }));
    round_trip::<PlacementCheck>(json!({"fits": false, "violations": [], "candidate_nodes": []}));
}

#[test]
fn openapi_declares_create_orb_contract() {
    let contract = include_str!("../../../api/nephos-api.yaml");
    assert!(contract.contains("- url: https://{cluster}/api/v1\n"));
    let path = contract
        .split_once("\n  /projects/{project}/orbs:\n")
        .unwrap()
        .1
        .split_once("\n  /")
        .unwrap()
        .0;
    let (path_parameters, post) = path.split_once("\n    post:\n").unwrap();
    assert!(post.starts_with("      operationId: createOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));
    let (operation_parameters, responses) = post.split_once("\n      responses:\n").unwrap();
    assert!(
        path_parameters
            .split("    get:\n")
            .next()
            .unwrap()
            .contains("#/components/parameters/ProjectId")
            || operation_parameters.contains("#/components/parameters/ProjectId")
    );
    for name in ["IdempotencyKey", "ValidateOnly"] {
        assert!(operation_parameters.contains(&format!("#/components/parameters/{name}")));
    }
    assert!(operation_parameters.contains(
        "      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              $ref: '#/components/schemas/OrbCreate'"
    ));
    for (status, schema) in [
        (StatusCode::ACCEPTED, "CreateResult"),
        (StatusCode::OK, "PlacementCheck"),
    ] {
        let response = responses
            .split_once(&format!("        '{}':\n", status.as_u16()))
            .unwrap()
            .1
            .split("\n        '")
            .next()
            .unwrap();
        assert!(response.contains(&format!("$ref: '#/components/schemas/{schema}'")));
    }

    assert!(
        contract.contains(
            "\n    ProjectId:\n      name: project\n      in: path\n      required: true\n"
        )
    );
    for (schema, expected) in [
        ("OrbCreate", ORB_CREATE_REQUIRED),
        ("CreateResult", CREATE_RESULT_REQUIRED),
        ("PlacementCheck", PLACEMENT_CHECK_REQUIRED),
    ] {
        let (_, schema) = contract.split_once(&format!("\n    {schema}:\n")).unwrap();
        let required: Vec<_> = schema
            .lines()
            .take_while(|line| line.starts_with("      "))
            .skip_while(|line| *line != "      required:")
            .skip(1)
            .map_while(|line| line.strip_prefix("      - "))
            .collect();
        assert_eq!(required, expected);
    }
}
