//! Verify enableImageRelease request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

const RELEASE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const NODE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";

struct EnableImageReleaseRequest {
    method: Method,
    path: String,
    headers: RequestHeaders,
    body: Option<EnableBody>,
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
struct ReleasePath {
    release: Uuid,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct EnableBody {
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

#[test]
fn request_matches_contract() {
    let request = EnableImageReleaseRequest {
        method: Method::POST,
        path: format!("/api/v1/admin/image-catalog/{RELEASE}/enable"),
        headers: RequestHeaders {
            idempotency_key: Some("synthetic-key".into()),
        },
        body: Some(EnableBody {
            node_id: Some(Uuid(NODE.into())),
        }),
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        format!("/api/v1/admin/image-catalog/{RELEASE}/enable")
    );
    let path = ReleasePath {
        release: Uuid(RELEASE.into()),
    };
    assert_eq!(
        serde_json::to_value(&path).unwrap(),
        json!({"release": RELEASE})
    );
    assert_eq!(
        serde_json::from_value::<ReleasePath>(json!({"release": RELEASE})).unwrap(),
        path
    );
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"Idempotency-Key": "synthetic-key"}));
    assert_eq!(
        serde_json::from_value::<RequestHeaders>(headers).unwrap(),
        request.headers
    );
    let body = serde_json::to_value(request.body.as_ref().unwrap()).unwrap();
    assert_eq!(body, json!({"node_id": NODE}));
    assert_eq!(
        serde_json::from_value::<EnableBody>(body).unwrap(),
        request.body.unwrap()
    );
    assert_eq!(
        serde_json::to_value(RequestHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::to_value(EnableBody { node_id: None }).unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<EnableBody>(json!({})).unwrap(),
        EnableBody { node_id: None }
    );
    let no_body: Option<EnableBody> = None;
    assert!(no_body.is_none());
}

#[test]
fn invalid_request_variants_are_rejected() {
    for value in [
        json!({}),
        json!({"release": null}),
        json!({"release": 42}),
        json!({"release": "bad-uuid"}),
        json!(null),
    ] {
        assert!(
            serde_json::from_value::<ReleasePath>(value.clone()).is_err(),
            "{value}"
        );
    }
    for value in [
        json!(null),
        json!(42),
        json!({"node_id": null}),
        json!({"node_id": false}),
        json!({"node_id": "bad-uuid"}),
    ] {
        assert!(
            serde_json::from_value::<EnableBody>(value.clone()).is_err(),
            "{value}"
        );
    }
    for value in [
        json!({"Idempotency-Key": null}),
        json!({"Idempotency-Key": 42}),
        json!({"Idempotency-Key": "a".repeat(256)}),
    ] {
        assert!(
            serde_json::from_value::<RequestHeaders>(value.clone()).is_err(),
            "{value}"
        );
    }
    assert!(
        serde_json::from_value::<RequestHeaders>(json!({"Idempotency-Key": "a".repeat(255)}))
            .is_ok()
    );
}

#[test]
fn accepted_operation_response_matches_contract() {
    let status = StatusCode::ACCEPTED;
    let location = format!("/api/v1/operations/{RELEASE}");
    let body = Operation {
        id: Uuid(RELEASE.into()),
        kind: "image_release.enable".into(),
        state: OperationState::Queued,
        target: Target {
            target_type: "image_release".into(),
            id: Uuid(RELEASE.into()),
        },
        steps: vec![],
        created_by: Actor {
            name: "Synthetic admin".into(),
            kind: ActorKind::Account,
        },
        created_at: "2026-12-19T08:22:00Z".into(),
    };
    assert_eq!(status.as_u16(), 202);
    assert_eq!(location, format!("/api/v1/operations/{RELEASE}"));
    let encoded = serde_json::to_value(&body).unwrap();
    assert_eq!(
        encoded,
        json!({"id": RELEASE, "kind": "image_release.enable", "state": "queued", "target": {"type": "image_release", "id": RELEASE}, "steps": [], "created_by": {"name": "Synthetic admin", "kind": "account"}, "created_at": "2026-12-19T08:22:00Z"})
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
