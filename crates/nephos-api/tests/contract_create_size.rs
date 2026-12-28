//! Verify createSize request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// The collection path has no path parameter or conditional header.
struct CreateSizeRequest {
    method: Method,
    path: &'static str,
    headers: CreateSizeHeaders,
    body: SizeCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreateSizeHeaders {
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "idempotency_key",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
}

fn idempotency_key<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    if value.chars().count() > 255 {
        return Err(D::Error::custom("Idempotency-Key exceeds 255 characters"));
    }
    Ok(Some(value))
}

fn catalog_name<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let mut bytes = value.bytes();
    if !bytes.next().is_some_and(|b| b.is_ascii_lowercase())
        || !bytes.all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    {
        return Err(D::Error::custom("invalid catalog name"));
    }
    Ok(value)
}

fn positive<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    let value = u64::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("must be positive"));
    }
    Ok(value)
}

fn millivcpu<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("must be positive"));
    }
    Ok(value)
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups
            .iter()
            .zip([8, 4, 4, 4, 12])
            .all(|(group, len)| group.len() == len && group.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(D::Error::custom("id must be a UUID"));
    }
    Ok(value)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SizeCreate {
    #[serde(deserialize_with = "catalog_name")]
    series: String,
    #[serde(deserialize_with = "catalog_name")]
    name: String,
    #[serde(deserialize_with = "millivcpu")]
    millivcpu: u32,
    #[serde(deserialize_with = "positive")]
    ram_mib: u64,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Size {
    #[serde(deserialize_with = "uuid")]
    id: String,
    series: String,
    name: String,
    full_name: String,
    #[serde(deserialize_with = "millivcpu")]
    millivcpu: u32,
    #[serde(deserialize_with = "positive")]
    ram_mib: u64,
    #[serde(
        default,
        deserialize_with = "present_integer",
        skip_serializing_if = "Option::is_none"
    )]
    workload_count: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

fn present_integer<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    i64::deserialize(deserializer).map(Some)
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct CreatedHeaders {
    #[serde(
        rename = "Location",
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    location: Option<String>,
    #[serde(
        rename = "ETag",
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn present_string<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

#[test]
fn create_size_request_matches_contract() {
    let request = CreateSizeRequest {
        method: Method::POST,
        path: "/api/v1/admin/sizes",
        headers: CreateSizeHeaders {
            idempotency_key: Some("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into()),
        },
        body: SizeCreate {
            series: "n1".into(),
            name: "medium".into(),
            millivcpu: 2000,
            ram_mib: 4096,
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(request.path, "/api/v1/admin/sizes");
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"})
    );
    assert_eq!(
        serde_json::from_value::<CreateSizeHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(CreateSizeHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert_eq!(
        serde_json::from_value::<CreateSizeHeaders>(json!({}))
            .unwrap()
            .idempotency_key,
        None
    );
    for invalid in [json!(null), json!(42), json!("a".repeat(256))] {
        assert!(
            serde_json::from_value::<CreateSizeHeaders>(json!({"Idempotency-Key": invalid}))
                .is_err()
        );
    }
    assert!(
        serde_json::from_value::<CreateSizeHeaders>(json!({"Idempotency-Key": "a".repeat(255)}))
            .is_ok()
    );
    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"series": "n1", "name": "medium", "millivcpu": 2000, "ram_mib": 4096})
    );
    assert_eq!(
        serde_json::from_value::<SizeCreate>(body).unwrap(),
        request.body
    );
}

#[test]
fn create_size_body_rejects_invalid_fields() {
    let valid = json!({"series": "n1", "name": "medium", "millivcpu": 2000, "ram_mib": 4096});
    for field in ["series", "name", "millivcpu", "ram_mib"] {
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SizeCreate>(missing).is_err(),
            "missing {field}"
        );
        let mut null = valid.clone();
        null[field] = json!(null);
        assert!(
            serde_json::from_value::<SizeCreate>(null).is_err(),
            "null {field}"
        );
    }
    for field in ["series", "name"] {
        for invalid in [
            json!(""),
            json!("1small"),
            json!("Small"),
            json!("a-b"),
            json!(42),
        ] {
            let mut value = valid.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<SizeCreate>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    for field in ["millivcpu", "ram_mib"] {
        for invalid in [json!(0), json!(-1), json!(1.5), json!("1")] {
            let mut value = valid.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<SizeCreate>(value).is_err(),
                "invalid {field}"
            );
        }
    }
    let mut value = valid.clone();
    value["millivcpu"] = json!(4294967296_u64);
    assert!(serde_json::from_value::<SizeCreate>(value).is_err());
    assert!(serde_json::from_value::<SizeCreate>(json!(null)).is_err());
}

#[test]
fn create_size_success_response_matches_contract() {
    let body = json!({"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "series": "n1", "name": "medium", "full_name": "n1.medium", "millivcpu": 2000, "ram_mib": 4096, "workload_count": 0, "etag": "\"size-v1\""});
    let size: Size = serde_json::from_value(body.clone()).unwrap();
    assert_eq!(serde_json::to_value(&size).unwrap(), body);
    assert_eq!(StatusCode::CREATED.as_u16(), 201);
    for field in ["id", "series", "name", "full_name", "millivcpu", "ram_mib"] {
        let mut missing = body.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Size>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("not-a-uuid")),
        ("series", json!(42)),
        ("name", json!(null)),
        ("full_name", json!(false)),
        ("millivcpu", json!(0)),
        ("millivcpu", json!(4294967296_u64)),
        ("ram_mib", json!(0)),
        ("workload_count", json!(null)),
    ] {
        let mut value = body.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Size>(value).is_err(),
            "invalid {field}"
        );
    }
    let mut without_count = body;
    without_count
        .as_object_mut()
        .unwrap()
        .remove("workload_count");
    assert_eq!(
        serde_json::from_value::<Size>(without_count)
            .unwrap()
            .workload_count,
        None
    );
    let headers = json!({"Location": "/api/v1/admin/sizes/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", "ETag": "\"size-v1\""});
    let decoded: CreatedHeaders = serde_json::from_value(headers.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), headers);
    assert!(serde_json::from_value::<CreatedHeaders>(json!({})).is_ok());
    for field in ["Location", "ETag"] {
        for invalid in [json!(null), json!(42)] {
            let mut value = headers.clone();
            value[field] = invalid;
            assert!(serde_json::from_value::<CreatedHeaders>(value).is_err());
        }
    }
}

#[test]
fn create_size_problem_responses_match_contract() {
    for (status, code, slug, title, code_text) in [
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
            ErrorCode::AlreadyExists,
            "already-exists",
            "Already Exists",
            "ALREADY_EXISTS",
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
        let mut fixture = Problem::new(&problem_type, title, status, code);
        if status == StatusCode::TOO_MANY_REQUESTS || status == StatusCode::SERVICE_UNAVAILABLE {
            fixture.retry_after_s = Some(30);
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        let mut expected = json!({"type": problem_type, "title": title, "status": status.as_u16(), "code": code_text});
        if fixture.retry_after_s.is_some() {
            expected["retry_after_s"] = json!(30);
        }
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
