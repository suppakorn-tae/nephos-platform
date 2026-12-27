//! Verify createImage request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Value, json};

const NODE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const OPERATION: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// The admin operation has no path or query parameters and requires a body.
struct CreateImageRequest {
    method: Method,
    path: &'static str,
    headers: RequestHeaders,
    body: ImageCreate,
}

#[derive(Debug, PartialEq)]
struct Uuid(String);

impl Serialize for Uuid {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for Uuid {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        let groups: Vec<_> = value.split('-').collect();
        if groups.len() != 5
            || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
                group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            return Err(D::Error::custom("expected UUID"));
        }
        Ok(Self(value))
    }
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct RequestHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ImageLocation {
    Nas,
    Node,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ImageCreate {
    name: String,
    location: ImageLocation,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    family: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    version: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    default_user: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    source_url: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    node_id: Option<Uuid>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Target {
    #[serde(rename = "type")]
    target_type: String,
    id: Uuid,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum OperationState {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ActorKind {
    Account,
    Iam,
    Nephos,
    Strata,
    Stratactl,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Actor {
    name: String,
    kind: ActorKind,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum StepState {
    Pending,
    Running,
    Done,
    Failed,
    Skipped,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct OperationStep {
    seq: u64,
    name: String,
    state: StepState,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Operation {
    id: Uuid,
    kind: String,
    state: OperationState,
    target: Target,
    steps: Vec<OperationStep>,
    created_by: Actor,
    created_at: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateResult {
    operation: Operation,
    resource: serde_json::Map<String, Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    generated_private_key: Option<String>,
}

#[test]
fn request_matches_contract() {
    let request = CreateImageRequest {
        method: Method::POST,
        path: "/api/v1/admin/images",
        headers: RequestHeaders {
            idempotency_key: Some("synthetic-key".into()),
        },
        body: ImageCreate {
            name: "synthetic-image".into(),
            location: ImageLocation::Node,
            family: Some("Synthetic".into()),
            version: Some("1.0".into()),
            description: Some("Test image".into()),
            default_user: Some("example".into()),
            source_url: Some("https://example.test/image.qcow2".into()),
            node_id: Some(Uuid(NODE.into())),
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/images");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"Idempotency-Key": "synthetic-key"}));
    assert_eq!(
        serde_json::from_value::<RequestHeaders>(headers).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"name":"synthetic-image", "location":"node", "family":"Synthetic", "version":"1.0", "description":"Test image", "default_user":"example", "source_url":"https://example.test/image.qcow2", "node_id":NODE})
    );
    assert_eq!(
        serde_json::from_value::<ImageCreate>(body).unwrap(),
        request.body
    );
    let minimal = json!({"name":"synthetic-image", "location":"nas"});
    assert_eq!(
        serde_json::to_value(serde_json::from_value::<ImageCreate>(minimal.clone()).unwrap())
            .unwrap(),
        minimal
    );
    assert!(
        serde_json::from_value::<ImageCreate>(json!({"name":"synthetic-image", "location":"node"}))
            .is_ok()
    );
}

#[test]
fn header_validation_matches_contract() {
    assert!(serde_json::from_value::<RequestHeaders>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key":"x".repeat(255)}))
            .is_ok()
    );
    for invalid in [json!(null), json!(42), json!("x".repeat(256))] {
        assert!(
            serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key":invalid})).is_err()
        );
    }
}

#[test]
fn body_validation_matches_contract() {
    let body = json!({"name":"test", "location":"node", "family":"family", "version":"1", "description":"description", "default_user":"user", "source_url":"https://example.test/image", "node_id":NODE});
    for field in ["name", "location"] {
        let mut value = body.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ImageCreate>(value).is_err(),
            "missing {field}"
        );
    }
    for field in [
        "name",
        "location",
        "family",
        "version",
        "description",
        "default_user",
        "source_url",
        "node_id",
    ] {
        for invalid in [json!(null), json!(42), json!(false)] {
            let mut value = body.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<ImageCreate>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    for (field, invalid) in [
        ("location", json!("cloud")),
        ("node_id", json!("not-a-uuid")),
    ] {
        let mut value = body.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ImageCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    assert!(serde_json::from_value::<ImageCreate>(json!(null)).is_err());
}

#[test]
fn accepted_response_matches_contract() {
    let status = StatusCode::ACCEPTED;
    let location = format!("/api/v1/operations/{OPERATION}");
    let response = CreateResult {
        operation: Operation {
            id: Uuid(OPERATION.into()), kind: "image.create".into(), state: OperationState::Queued,
            target: Target { target_type: "image".into(), id: Uuid(NODE.into()) },
            steps: vec![], created_by: Actor { name: "Synthetic admin".into(), kind: ActorKind::Account },
            created_at: "2026-12-19T08:22:00Z".into(),
        },
        resource: json!({"id": NODE, "name":"synthetic-image", "location":"node", "state":"uploading", "size_bytes":0, "enabled":false, "uploaded_at":"2026-12-19T08:22:00Z"}).as_object().unwrap().clone(),
        generated_private_key: None,
    };
    assert_eq!(status.as_u16(), 202);
    assert_eq!(location, format!("/api/v1/operations/{OPERATION}"));
    let encoded = serde_json::to_value(&response).unwrap();
    assert_eq!(
        encoded,
        json!({"operation":{"id":OPERATION,"kind":"image.create","state":"queued","target":{"type":"image","id":NODE},"steps":[],"created_by":{"name":"Synthetic admin","kind":"account"},"created_at":"2026-12-19T08:22:00Z"},"resource":{"id":NODE,"name":"synthetic-image","location":"node","state":"uploading","size_bytes":0,"enabled":false,"uploaded_at":"2026-12-19T08:22:00Z"}})
    );
    assert_eq!(
        serde_json::from_value::<CreateResult>(encoded.clone()).unwrap(),
        response
    );
    for field in ["operation", "resource"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<CreateResult>(value).is_err(),
            "missing {field}"
        );
    }
    let mut invalid = encoded;
    invalid["resource"] = json!([]);
    assert!(serde_json::from_value::<CreateResult>(invalid).is_err());
}

#[test]
fn problem_responses_match_contract() {
    for (status, code, slug, title, encoded_code) in [
        (
            StatusCode::BAD_REQUEST,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            StatusCode::UNAUTHORIZED,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            StatusCode::FORBIDDEN,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            StatusCode::NOT_FOUND,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            StatusCode::CONFLICT,
            ErrorCode::Conflict,
            "conflict",
            "Conflict",
            "CONFLICT",
        ),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::IdempotencyKeyReused,
            "idempotency-key-reused",
            "Idempotency Key Reused",
            "IDEMPOTENCY_KEY_REUSED",
        ),
        (
            StatusCode::TOO_MANY_REQUESTS,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            ErrorCode::Unavailable,
            "unavailable",
            "Unavailable",
            "UNAVAILABLE",
        ),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::Internal,
            "internal",
            "Internal",
            "INTERNAL",
        ),
        (
            StatusCode::GATEWAY_TIMEOUT,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{slug}");
        let fixture = Problem::new(&problem_type, title, status, code);
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(
            encoded,
            json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": encoded_code})
        );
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
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
            ("retry_after_s", json!("30")),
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
