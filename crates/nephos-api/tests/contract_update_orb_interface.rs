//! Verify updateOrbInterface request and response fixtures against the API contract.

use std::net::Ipv4Addr;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/orbs/{orb}/interfaces/{nic}";
const MERGE_PATCH: &str = "application/merge-patch+json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const ORB: &str = "0195fa62-4820-7000-8000-000000000002";
const NIC: &str = "0195fa62-4820-7000-8000-000000000003";
const GROUP: &str = "0195fa62-4820-7000-8000-000000000004";
const VPC: &str = "0195fa62-4820-7000-8000-000000000005";
const SUBNET: &str = "0195fa62-4820-7000-8000-000000000006";
const PUBLIC_IP: &str = "0195fa62-4820-7000-8000-000000000007";
const POOL: &str = "0195fa62-4820-7000-8000-000000000008";
const OLD_ETAG: &str = "\"nic-v1\"";
const NEW_ETAG: &str = "\"nic-v2\"";

#[derive(Deserialize, Serialize)]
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

#[derive(Deserialize, Serialize)]
struct UpdateOrbInterfacePath {
    project: Uuid,
    orb: Uuid,
    nic: Uuid,
}

#[derive(Deserialize, Serialize)]
struct UpdateOrbInterfaceHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Deserialize, Serialize)]
struct InterfaceUpdate {
    security_group_ids: Vec<Uuid>,
}

#[derive(Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

#[derive(Deserialize, Serialize)]
struct PublicIp {
    id: Uuid,
    address: Ipv4Addr,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pool: Option<ResourceRef>,
}

#[derive(Deserialize, Serialize)]
struct Interface {
    id: Uuid,
    vpc: ResourceRef,
    subnet: ResourceRef,
    private_ip: Ipv4Addr,
    mac: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    security_groups: Option<Vec<ResourceRef>>,
    // The schema allows public_ip to be omitted or explicitly null.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    public_ip: Option<Option<PublicIp>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    dns_names: Option<Vec<String>>,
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

fn path_json() -> Value {
    json!({"project": PROJECT, "orb": ORB, "nic": NIC})
}

#[test]
fn request_matches_contract() {
    let path: UpdateOrbInterfacePath = round_trip(path_json());
    let headers: UpdateOrbInterfaceHeaders = round_trip(json!({"If-Match": OLD_ETAG}));
    let wire = json!({"security_group_ids": [GROUP]});
    let body: InterfaceUpdate = round_trip(wire.clone());
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{orb}", &path.orb.0)
        .replace("{nic}", &path.nic.0);
    let request = Request::patch(format!("/api/v1{route}"))
        .header(header::IF_MATCH, headers.if_match.unwrap())
        .header(header::CONTENT_TYPE, MERGE_PATCH)
        .body(serde_json::to_vec(&body).unwrap())
        .unwrap();

    assert_eq!(request.method(), Method::PATCH);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/orbs/{ORB}/interfaces/{NIC}")
    );
    assert_eq!(request.headers()[header::IF_MATCH], OLD_ETAG);
    assert_eq!(request.headers()[header::CONTENT_TYPE], MERGE_PATCH);
    assert_eq!(
        serde_json::from_slice::<Value>(request.body()).unwrap(),
        wire
    );

    round_trip::<UpdateOrbInterfaceHeaders>(json!({}));
    round_trip::<InterfaceUpdate>(json!({"security_group_ids": []}));
}

#[test]
fn invalid_request_fixtures_fail_to_deserialize() {
    let path = path_json();
    reject_missing::<UpdateOrbInterfacePath>(&path, &["project", "orb", "nic"]);
    for field in ["project", "orb", "nic"] {
        let mut invalid = path.clone();
        invalid[field] = json!("bad-uuid");
        assert!(
            serde_json::from_value::<UpdateOrbInterfacePath>(invalid).is_err(),
            "invalid {field}"
        );
    }
    for value in [Value::Null, json!(42)] {
        assert!(
            serde_json::from_value::<UpdateOrbInterfaceHeaders>(json!({"If-Match": value}))
                .is_err()
        );
    }

    assert!(serde_json::from_slice::<InterfaceUpdate>(b"").is_err());
    reject_missing::<InterfaceUpdate>(
        &json!({"security_group_ids": [GROUP]}),
        &["security_group_ids"],
    );
    for invalid in [
        Value::Null,
        json!({"security_group_ids": null}),
        json!({"security_group_ids": GROUP}),
        json!({"security_group_ids": [GROUP, "bad-uuid"]}),
    ] {
        assert!(
            serde_json::from_value::<InterfaceUpdate>(invalid.clone()).is_err(),
            "invalid merge patch {invalid}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let mut wire = json!({
        "id": NIC,
        "vpc": {"id": VPC, "name": "fixture-vpc"},
        "subnet": {"id": SUBNET, "name": "fixture-subnet"},
        "private_ip": "192.0.2.10",
        "mac": "02:00:00:00:00:01",
        "security_groups": [{"id": GROUP, "name": "fixture-group"}],
        "public_ip": {
            "id": PUBLIC_IP,
            "address": "198.51.100.10",
            "pool": {"id": POOL, "name": "fixture-pool"}
        },
        "dns_names": ["fixture-orb.example.test"]
    });
    let interface: Interface = round_trip(wire.clone());
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ETAG, NEW_ETAG)
        .body(serde_json::to_vec(&interface).unwrap())
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "application/json");
    assert_eq!(response.headers()[header::ETAG], NEW_ETAG);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        wire
    );

    let schemas = block(CONTRACT, 2, "schemas");
    let interface_schema = block(schemas, 4, "Interface");
    let required = list(interface_schema, 6, "required");
    assert_eq!(required, ["id", "vpc", "subnet", "private_ip", "mac"]);
    reject_missing::<Interface>(&wire, &required);

    let public_ip = block(interface_schema, 8, "public_ip");
    let required = list(public_ip, 10, "required");
    assert_eq!(required, ["id", "address"]);
    reject_missing::<PublicIp>(&wire["public_ip"], &required);

    let required = list(block(schemas, 4, "Ref"), 6, "required");
    assert_eq!(required, ["id", "name"]);
    for resource in [
        &wire["vpc"],
        &wire["subnet"],
        &wire["security_groups"][0],
        &wire["public_ip"]["pool"],
    ] {
        reject_missing::<ResourceRef>(resource, &required);
    }

    wire["public_ip"] = Value::Null;
    round_trip::<Interface>(wire.clone());
    for field in ["public_ip", "security_groups", "dns_names"] {
        wire.as_object_mut().unwrap().remove(field);
    }
    round_trip::<Interface>(wire);
}

// Read mapping blocks from the generated YAML using its stable indentation.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    let marker = format!("{:indent$}{key}:\n", "");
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

fn list<'a>(source: &'a str, indent: usize, key: &str) -> Vec<&'a str> {
    let marker = format!("{:indent$}{key}:", "");
    let item = format!("{:indent$}- ", "");
    source
        .lines()
        .skip_while(|line| *line != marker)
        .skip(1)
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_update_orb_interface_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(CONTRACT, 2, PATH);
    let patch = block(path, 4, "patch");
    assert!(patch.starts_with("      operationId: updateOrbInterface\n"));
    assert!(patch.contains("      x-min-role: member\n"));

    let mut parameters = list(path, 4, "parameters");
    parameters.extend(list(patch, 6, "parameters"));
    let definitions = block(CONTRACT, 2, "parameters");
    for (component, name, location, required) in [
        ("ProjectId", "project", "path", true),
        ("OrbId", "orb", "path", true),
        ("NicId", "nic", "path", true),
        ("IfMatch", "If-Match", "header", false),
    ] {
        let reference = format!("$ref: '#/components/parameters/{component}'");
        assert!(
            parameters.contains(&reference.as_str()),
            "missing effective parameter {name}"
        );
        let parameter = block(definitions, 4, component);
        assert!(parameter.starts_with(&format!("      name: {name}\n      in: {location}\n")));
        assert_eq!(parameter.contains("      required: true\n"), required);
        let schema = block(parameter, 6, "schema");
        assert!(schema.contains("        type: string\n"));
        if location == "path" {
            assert!(schema.contains("        format: uuid\n"));
        }
    }

    let request = block(patch, 6, "requestBody");
    assert!(request.contains("        required: true\n"));
    assert!(
        block(request, 10, MERGE_PATCH).contains("$ref: '#/components/schemas/InterfaceUpdate'")
    );
    let update = block(block(CONTRACT, 2, "schemas"), 4, "InterfaceUpdate");
    assert!(update.starts_with("      type: object\n"));
    assert_eq!(list(update, 6, "required"), ["security_group_ids"]);
    let groups = block(update, 8, "security_group_ids");
    assert!(groups.starts_with("          type: array\n"));
    assert!(
        block(groups, 10, "items")
            .starts_with("            type: string\n            format: uuid\n")
    );

    let responses = block(patch, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    assert!(block(ok, 12, "application/json").contains("$ref: '#/components/schemas/Interface'"));
    assert!(block(ok, 12, "ETag").contains("$ref: '#/components/headers/ETag'"));
}
