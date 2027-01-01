//! Verify getBackup request and response fixtures against the API contract.

use std::num::NonZeroU64;

use axum::http::{Method, Request, Response, StatusCode, header};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

const CONTRACT: &str = include_str!("../../../api/nephos-api.yaml");
const PATH: &str = "/projects/{project}/backups/{backup}";
const JSON: &str = "application/json";
const PROJECT: &str = "0195fa62-4820-7000-8000-000000000001";
const BACKUP: &str = "0195fa62-4820-7000-8000-000000000002";
const ROOT_VOLUME: &str = "0195fa62-4820-7000-8000-000000000003";
const DATA_VOLUME: &str = "0195fa62-4820-7000-8000-000000000004";
const DESTINATION: &str = "0195fa62-4820-7000-8000-000000000005";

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

#[derive(Debug, Deserialize, Serialize)]
struct GetBackupPath {
    project: Uuid,
    backup: Uuid,
}

#[derive(Debug, Deserialize, Serialize)]
struct Backup {
    id: Uuid,
    project_id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    destination_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    workload: Option<ResourceRef>,
    state: BackupState,
    #[serde(skip_serializing_if = "Option::is_none")]
    started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    files: Vec<VerifiedBackupFile>,
    manifest_verified: bool,
    size_bytes: i64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum BackupState {
    Queued,
    Running,
    Succeeded,
    Failed,
}

// The verified-manifest response fixture requires the source disk fields.
#[derive(Debug, Deserialize, Serialize)]
struct VerifiedBackupFile {
    #[serde(skip_serializing_if = "Option::is_none")]
    volume: Option<ResourceRef>,
    size_bytes: i64,
    source_volume_id: Uuid,
    kind: BackupDiskKind,
    source_size_bytes: NonZeroU64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum BackupDiskKind {
    Root,
    Data,
}

#[derive(Debug, Deserialize, Serialize)]
struct ResourceRef {
    id: Uuid,
    name: String,
}

fn round_trip<T: DeserializeOwned + Serialize>(wire: Value) -> T {
    let fixture: T = serde_json::from_value(wire.clone()).unwrap();
    assert_eq!(serde_json::to_value(&fixture).unwrap(), wire);
    fixture
}

fn reject_missing<T: DeserializeOwned>(wire: &Value, required: &[&str]) {
    assert!(!required.is_empty());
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
    let path: GetBackupPath = round_trip(json!({"project": PROJECT, "backup": BACKUP}));
    let route = PATH
        .replace("{project}", &path.project.0)
        .replace("{backup}", &path.backup.0);
    let request = Request::get(format!("/api/v1{route}"))
        .body(Vec::<u8>::new())
        .unwrap();

    assert_eq!(request.method(), Method::GET);
    assert_eq!(
        request.uri().path(),
        format!("/api/v1/projects/{PROJECT}/backups/{BACKUP}")
    );
    assert!(request.uri().query().is_none());
    assert!(request.headers().is_empty());
    assert!(request.body().is_empty());
}

#[test]
fn invalid_path_parameters_are_rejected() {
    let path = json!({"project": PROJECT, "backup": BACKUP});
    reject_missing::<GetBackupPath>(&path, &["project", "backup"]);
    for field in ["project", "backup"] {
        for value in [json!("bad-uuid"), json!(42), Value::Null] {
            let mut invalid = path.clone();
            invalid[field] = value;
            assert!(
                serde_json::from_value::<GetBackupPath>(invalid).is_err(),
                "invalid {field}"
            );
        }
    }
}

#[test]
fn success_response_matches_contract() {
    // The deleted Orb and volumes have no live references in the response.
    let backup = json!({
        "id": BACKUP,
        "project_id": PROJECT,
        "destination_id": DESTINATION,
        "state": "succeeded",
        "started_at": "2026-01-02T03:04:05Z",
        "finished_at": "2026-01-02T03:05:05Z",
        "files": [
            {
                "size_bytes": 4096,
                "source_volume_id": ROOT_VOLUME,
                "kind": "root",
                "source_size_bytes": 1073741824
            },
            {
                "size_bytes": 8192,
                "source_volume_id": DATA_VOLUME,
                "kind": "data",
                "source_size_bytes": 2147483648_i64
            }
        ],
        "manifest_verified": true,
        "size_bytes": 12288
    });
    let response = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, JSON)
        .body(serde_json::to_vec(&round_trip::<Backup>(backup.clone())).unwrap())
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], JSON);
    assert_eq!(
        serde_json::from_slice::<Value>(response.body()).unwrap(),
        backup
    );
    reject_missing::<Backup>(&backup, &required_fields(schema("Backup"), 6));

    let verified = block(schema("Backup"), 6, "then");
    let files = block(block(verified, 8, "properties"), 10, "files");
    let verified_fields = required_fields(block(files, 12, "items"), 14);
    assert_eq!(
        verified_fields,
        ["source_volume_id", "kind", "source_size_bytes"]
    );
    let file_fields = required_fields(schema("BackupFile"), 6);
    for file in backup["files"].as_array().unwrap() {
        reject_missing::<VerifiedBackupFile>(file, &file_fields);
        reject_missing::<VerifiedBackupFile>(file, &verified_fields);
    }
}

// Read blocks from the generated YAML using its stable indentation, including
// sequence items aligned with the key that owns them.
fn block<'a>(source: &'a str, indent: usize, key: &str) -> &'a str {
    optional_block(source, indent, key).unwrap_or_else(|| panic!("missing OpenAPI block {key}"))
}

fn optional_block<'a>(source: &'a str, indent: usize, key: &str) -> Option<&'a str> {
    let marker = format!("{:indent$}{key}:\n", "");
    let content = source.strip_prefix(&marker).or_else(|| {
        source
            .split_once(&format!("\n{marker}"))
            .map(|(_, body)| body)
    })?;
    let child = " ".repeat(indent + 2);
    let item = format!("{:indent$}- ", "");
    let len = content
        .split_inclusive('\n')
        .take_while(|line| line.starts_with(&child) || line.starts_with(&item))
        .map(str::len)
        .sum();
    Some(&content[..len])
}

fn schema(name: &str) -> &'static str {
    block(
        block(block(CONTRACT, 0, "components"), 2, "schemas"),
        4,
        name,
    )
}

fn required_fields(source: &str, indent: usize) -> Vec<&str> {
    let item = format!("{:indent$}- ", "");
    block(source, indent, "required")
        .lines()
        .map_while(|line| line.strip_prefix(&item))
        .collect()
}

#[test]
fn openapi_declares_get_backup_contract() {
    assert!(CONTRACT.contains("- url: https://{cluster}/api/v1\n"));
    let path = block(block(CONTRACT, 0, "paths"), 2, PATH);
    let get = block(path, 4, "get");
    assert!(get.starts_with("      operationId: getBackup\n"));
    assert!(get.contains("      x-min-role: viewer\n"));
    assert!(get.contains("      x-write: false\n"));

    let components = block(block(CONTRACT, 0, "components"), 2, "parameters");
    let path_parameters = optional_block(path, 4, "parameters").unwrap_or_default();
    let get_parameters = optional_block(get, 6, "parameters").unwrap_or_default();
    // Path-item parameters apply to GET along with its own parameters.
    let parameters: Vec<_> = path_parameters
        .lines()
        .chain(get_parameters.lines())
        .map(str::trim_start)
        .collect();
    assert_eq!(parameters.len(), 2);
    for (component, name) in [("ProjectId", "project"), ("BackupId", "backup")] {
        let reference = format!("- $ref: '#/components/parameters/{component}'");
        assert!(parameters.contains(&reference.as_str()), "missing {name}");
        let parameter = block(components, 4, component);
        assert!(parameter.starts_with(&format!(
            "      name: {name}\n      in: path\n      required: true\n"
        )));
        let parameter_schema = block(parameter, 6, "schema");
        assert!(parameter_schema.contains("        type: string\n"));
        assert!(parameter_schema.contains("        format: uuid\n"));
    }
    assert!(optional_block(get, 6, "requestBody").is_none());

    let responses = block(get, 6, "responses");
    let ok = block(responses, 8, &format!("'{}'", StatusCode::OK.as_u16()));
    let content = block(ok, 10, "content");
    assert!(block(content, 12, JSON).contains("$ref: '#/components/schemas/Backup'"));
    assert!(block(responses, 8, "'400'").contains("$ref: '#/components/responses/BadRequest'"));

    let backup_properties = block(schema("Backup"), 6, "properties");
    let files = block(backup_properties, 8, "files");
    assert!(files.starts_with("          type: array\n"));
    assert_eq!(
        block(files, 10, "items"),
        "            $ref: '#/components/schemas/BackupFile'\n"
    );

    let file_properties = block(schema("BackupFile"), 6, "properties");
    let source_id = block(file_properties, 8, "source_volume_id");
    assert!(source_id.starts_with("          type: string\n          format: uuid\n"));
    let kind = block(file_properties, 8, "kind");
    assert_eq!(
        block(kind, 10, "enum"),
        "          - root\n          - data\n"
    );
    let source_size = block(file_properties, 8, "source_size_bytes");
    assert!(source_size.starts_with("          type: integer\n"));
    assert!(source_size.contains("          minimum: 1\n"));
}
