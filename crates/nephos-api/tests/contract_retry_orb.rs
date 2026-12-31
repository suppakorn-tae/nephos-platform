//! Verify retryOrb request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Request, StatusCode};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH_TEMPLATE: &str = "/projects/{project}/orbs/{orb}/retry";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const SIZE: &str = "0195fa62-4820-7000-8000-000000000003";
const KEY: &str = "0195fa62-4820-7000-8000-000000000004";
const JOB: &str = "0195fa62-4820-7000-8000-000000000005";
const ETAG: &str = "\"orb-v1\"";

#[derive(Debug, Deserialize, Serialize)]
struct Uuid(#[serde(deserialize_with = "uuid")] String);

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        Ok(value)
    } else {
        Err(D::Error::custom("expected a UUID string"))
    }
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let key = String::deserialize(deserializer)?;
    if key.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(key))
}

fn whole_vcpus<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if !(1_000..=256_000).contains(&value) || !value.is_multiple_of(1_000) {
        return Err(D::Error::custom("expected 1 to 256 whole vCPUs"));
    }
    Ok(value)
}

fn ram_mib<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if value < 128 {
        return Err(D::Error::custom("ram_mib must be at least 128"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, Serialize)]
struct RetryOrbPath {
    project: Uuid,
    orb: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct RetryOrbHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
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
struct RetryRequest {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    size: Option<OrbSizeChoice>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: OperationTarget,
    steps: Vec<OperationStep>,
    created_by: Actor,
    created_at: String,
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
struct OperationTarget {
    #[serde(rename = "type")]
    resource_type: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct OperationStep {
    seq: NonZeroU64,
    name: String,
    state: StepState,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum StepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

#[derive(Debug, Deserialize, Serialize)]
struct Actor {
    name: String,
    kind: ActorKind,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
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
    let path: RetryOrbPath = round_trip(json!({"project": PROJECT, "orb": ORB}));
    let headers: RetryOrbHeaders = round_trip(json!({"Idempotency-Key": KEY, "If-Match": ETAG}));
    let body = round_trip::<RetryRequest>(json!({"size": {"size_id": SIZE}}));
    let route = PATH_TEMPLATE
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0);
    let request = Request::post(format!("/api/v1{route}"))
        .header("Idempotency-Key", headers.idempotency_key.unwrap())
        .header("If-Match", headers.if_match.unwrap())
        .header("Content-Type", "application/json")
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/retry")
    );
    assert_eq!(request.headers()["Idempotency-Key"], KEY);
    assert_eq!(request.headers()["If-Match"], ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        json!({"size": {"size_id": SIZE}})
    );
    round_trip::<RetryOrbHeaders>(json!({}));
    round_trip::<RetryRequest>(json!({}));
    round_trip::<RetryRequest>(json!({"size": {"millivcpu": 2_000, "ram_mib": 1_024}}));
}

#[test]
fn invalid_requests_are_rejected() {
    reject_missing::<RetryOrbPath>(
        &json!({"project": PROJECT, "orb": ORB}),
        &["project", "orb"],
    );
    for path in [
        json!({"project": "bad", "orb": ORB}),
        json!({"project": PROJECT, "orb": "bad"}),
    ] {
        assert!(serde_json::from_value::<RetryOrbPath>(path).is_err());
    }
    for headers in [
        json!({"Idempotency-Key": "x".repeat(256)}),
        json!({"Idempotency-Key": null}),
        json!({"If-Match": null}),
        json!({"If-Match": 42}),
    ] {
        assert!(serde_json::from_value::<RetryOrbHeaders>(headers).is_err());
    }

    assert!(serde_json::from_slice::<RetryRequest>(b"").is_err());
    for body in [
        json!(null),
        json!({"size": null}),
        json!({"size": {"size_id": "bad"}}),
        json!({"size": {"millivcpu": 2_000}}),
        json!({"size": {"ram_mib": 1_024}}),
        json!({"size": {"millivcpu": 1_500, "ram_mib": 1_024}}),
        json!({"size": {"millivcpu": 257_000, "ram_mib": 1_024}}),
        json!({"size": {"millivcpu": 2_000, "ram_mib": 127}}),
        json!({"size": {"size_id": SIZE, "millivcpu": 2_000, "ram_mib": 1_024}}),
    ] {
        assert!(
            serde_json::from_value::<RetryRequest>(body.clone()).is_err(),
            "invalid retry body {body}"
        );
    }
}

#[test]
fn accepted_response_matches_operation() {
    let response = json!({
        "id": JOB,
        "kind": "orb.retry",
        "state": "queued",
        "target": {"type": "orb", "id": ORB},
        "steps": [{"seq": 1, "name": "Provision synthetic Orb", "state": "pending"}],
        "created_by": {"name": "fixture-member", "kind": "account"},
        "created_at": "2026-01-01T00:00:00Z"
    });
    round_trip::<Operation>(response.clone());
    reject_missing::<Operation>(&response, &schema_required("Operation"));
    reject_missing::<OperationTarget>(&response["target"], &["type", "id"]);
    reject_missing::<OperationStep>(&response["steps"][0], &schema_required("OperationStep"));
    reject_missing::<Actor>(&response["created_by"], &schema_required("Actor"));

    assert!(serde_json::from_value::<Operation>(json!({"operation": response})).is_err());
}

// Read blocks from the generated OpenAPI YAML using its stable indentation.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    let marker = format!("{0:indent$}{key}:\n", "");
    let content = source
        .strip_prefix(&marker)
        .or_else(|| {
            source
                .split_once(&format!("\n{marker}"))
                .map(|(_, body)| body)
        })
        .unwrap_or_else(|| panic!("missing OpenAPI block {key}"));
    let prefix = " ".repeat(indent + 2);
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&prefix))
        .map(str::len)
        .sum();
    &content[..len]
}

fn schema_required(name: &str) -> Vec<&'static str> {
    block(CONTRACT, 4, name)
        .lines()
        .skip_while(|line| *line != "      required:")
        .skip(1)
        .map_while(|line| line.strip_prefix("      - "))
        .collect()
}

#[test]
fn openapi_declares_retry_orb_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH_TEMPLATE);
    let post = block(path, 4, "post");
    assert!(post.starts_with("      operationId: retryOrb\n"));
    assert!(post.contains("      x-min-role: member\n"));

    // OpenAPI permits parameters on the path item or the operation.
    for (reference, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("IdempotencyKey", "Idempotency-Key", "header", false),
        ("IfMatch", "If-Match", "header", false),
    ] {
        let parameter_ref = format!("- $ref: '#/components/parameters/{reference}'");
        assert!(
            path.lines()
                .any(|line| line.strip_prefix("    ") == Some(&parameter_ref))
                || post
                    .lines()
                    .any(|line| line.strip_prefix("      ") == Some(&parameter_ref)),
            "missing effective parameter {name}"
        );
        let parameter = block(CONTRACT, 4, reference);
        assert!(parameter.contains(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }

    let request = block(post, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(
        block(request, 10, "application/json")
            .contains("$ref: '#/components/schemas/RetryRequest'")
    );
    let retry = block(CONTRACT, 4, "RetryRequest");
    assert!(block(retry, 8, "size").contains("$ref: '#/components/schemas/OrbSizeChoice'"));
    assert!(schema_required("RetryRequest").is_empty());

    let accepted = format!("'{}'", StatusCode::ACCEPTED.as_u16());
    assert_eq!(
        block(post, 8, &accepted).trim(),
        "$ref: '#/components/responses/Accepted'"
    );
    let response = block(CONTRACT, 4, "Accepted");
    assert!(
        block(response, 8, "application/json").contains("$ref: '#/components/schemas/Operation'")
    );
}
