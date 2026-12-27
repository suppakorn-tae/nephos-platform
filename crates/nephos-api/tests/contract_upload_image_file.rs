//! Verify uploadImageFile request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const IMAGE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const OPERATION: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

struct UploadRequest {
    method: Method,
    path: String,
    content_type: &'static str,
    content_range: Option<&'static str>,
    body: Option<Vec<u8>>,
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ImagePath {
    image: Uuid,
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

#[test]
fn request_matches_contract() {
    let path = ImagePath {
        image: Uuid(IMAGE.into()),
    };
    let request = UploadRequest {
        method: Method::PUT,
        path: format!("/api/v1/admin/images/{IMAGE}/file"),
        content_type: "application/octet-stream",
        // The description supports resumable chunks; no header schema is declared.
        content_range: Some("bytes 0-3/4"),
        body: Some(vec![0x00, 0xff, 0x7f, 0x80]),
    };
    assert_eq!(request.method, Method::PUT);
    assert_eq!(request.path, format!("/api/v1/admin/images/{IMAGE}/file"));
    assert_eq!(request.content_type, "application/octet-stream");
    assert_eq!(request.content_range, Some("bytes 0-3/4"));
    assert_eq!(request.body.as_deref(), Some(&[0x00, 0xff, 0x7f, 0x80][..]));
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"image": IMAGE}));
    assert_eq!(serde_json::from_value::<ImagePath>(encoded).unwrap(), path);
}

#[test]
fn invalid_path_variants_are_rejected() {
    for value in [
        json!({}),
        json!({"image": null}),
        json!({"image": 42}),
        json!({"image": false}),
        json!({"image": "bad-uuid"}),
        json!({"image": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ImagePath>(value.clone()).is_err(),
            "{value}"
        );
    }
    // Presence is required, but the binary schema declares no minimum length.
    let missing_body: Option<Vec<u8>> = None;
    let empty_body = Some(Vec::<u8>::new());
    assert!(missing_body.is_none());
    assert!(empty_body.is_some());
}

#[test]
fn accepted_operation_response_matches_contract() {
    let status = StatusCode::ACCEPTED;
    let location = format!("/api/v1/operations/{OPERATION}");
    let body = Operation {
        id: Uuid(OPERATION.into()),
        kind: "image.upload".into(),
        state: OperationState::Queued,
        target: Target {
            target_type: "image".into(),
            id: Uuid(IMAGE.into()),
        },
        steps: vec![],
        created_by: Actor {
            name: "Synthetic admin".into(),
            kind: ActorKind::Account,
        },
        created_at: "2026-12-19T08:22:00Z".into(),
    };
    assert_eq!(status.as_u16(), 202);
    assert_eq!(location, format!("/api/v1/operations/{OPERATION}"));
    let encoded = serde_json::to_value(&body).unwrap();
    assert_eq!(
        encoded,
        json!({"id": OPERATION, "kind": "image.upload", "state": "queued", "target": {"type": "image", "id": IMAGE}, "steps": [], "created_by": {"name": "Synthetic admin", "kind": "account"}, "created_at": "2026-12-19T08:22:00Z"})
    );
    assert_eq!(
        serde_json::from_value::<Operation>(encoded.clone()).unwrap(),
        body
    );
    for field in [
        "id",
        "kind",
        "state",
        "target",
        "steps",
        "created_by",
        "created_at",
    ] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Operation>(missing).is_err(),
            "missing {field}"
        );
    }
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
            ErrorCode::FailedPrecondition,
            "failed-precondition",
            "Failed Precondition",
            "FAILED_PRECONDITION",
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
