//! Verify setQuotaDefaults request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// PATCH /api/v1/admin/quota-defaults (operationId setQuotaDefaults, tag
// 'Admin: people') requires the admin role (x-min-role) and writes
// quota_default rows (x-write). Its only parameter is the optional If-Match
// header (components/parameters/IfMatch) for optimistic concurrency, and the
// required body is a JSON merge patch (application/merge-patch+json) against
// the QuotaDefaults schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Headers {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Request {
    headers: Headers,
    body: QuotaDefaultsPatch,
}

// QuotaDefaults caps are non-negative integers; a null value removes the
// default cap, so every property is optional and contract-nullable. etag is
// readOnly and belongs to the response only.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaDefaultsPatch {
    #[serde(skip_serializing_if = "Option::is_none")]
    millivcpu: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ram_mib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_gib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    public_ip: Option<i64>,
}

// The 200 response carries the stored QuotaDefaults and a fresh strong ETag
// header; etag is readOnly and non-nullable when present.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaDefaults {
    #[serde(skip_serializing_if = "Option::is_none")]
    millivcpu: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ram_mib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    disk_gib: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    public_ip: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

#[test]
fn set_quota_defaults_request_matches_contract() {
    let method = Method::PATCH;
    let path = "/api/v1/admin/quota-defaults";
    assert_eq!(method, Method::PATCH);
    assert_eq!(path, "/api/v1/admin/quota-defaults");
    let request = Request {
        headers: Headers {
            if_match: Some("\"quota-defaults-v1\"".into()),
        },
        body: QuotaDefaultsPatch {
            millivcpu: Some(4000),
            ram_mib: Some(8192),
            disk_gib: Some(100),
            public_ip: Some(2),
        },
    };
    let encoded = serde_json::to_value(&request).unwrap();
    assert_eq!(
        encoded,
        json!({"headers": {"If-Match": "\"quota-defaults-v1\""}, "body": {
            "millivcpu": 4000, "ram_mib": 8192, "disk_gib": 100, "public_ip": 2
        }})
    );
    assert_eq!(
        serde_json::from_value::<Request>(encoded.clone()).unwrap(),
        request
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    let mut unconditional = encoded.clone();
    unconditional["headers"] = json!({});
    let parsed = serde_json::from_value::<Request>(unconditional.clone()).unwrap();
    assert_eq!(serde_json::to_value(parsed).unwrap(), unconditional);
    assert!(serde_json::from_value::<Headers>(json!({"If-Match": null})).is_err());
    assert!(serde_json::from_value::<Headers>(json!({"If-Match": 42})).is_err());
    // The body is required and must be an object. QuotaDefaults has no
    // required properties, so an empty merge patch and null resets are valid.
    assert!(serde_json::from_value::<Request>(json!({"headers": {}})).is_err());
    assert!(serde_json::from_value::<Request>(json!({"headers": {}, "body": null})).is_err());
    assert!(serde_json::from_value::<QuotaDefaultsPatch>(json!({})).is_ok());
    let removed = serde_json::from_value::<QuotaDefaultsPatch>(json!({
        "millivcpu": null, "ram_mib": null, "disk_gib": null, "public_ip": null
    }))
    .unwrap();
    assert_eq!(
        removed,
        QuotaDefaultsPatch {
            millivcpu: None,
            ram_mib: None,
            disk_gib: None,
            public_ip: None,
        }
    );
    for (field, invalid) in [
        ("millivcpu", json!("4000")),
        ("ram_mib", json!(8.5)),
        ("disk_gib", json!(true)),
        ("public_ip", json!("two")),
    ] {
        assert!(
            serde_json::from_value::<QuotaDefaultsPatch>(json!({field: invalid})).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn set_quota_defaults_success_response_matches_contract() {
    // The only declared success is 200 with the stored QuotaDefaults body and
    // a fresh ETag header; 204 is not declared for this operation.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let response = QuotaDefaults {
        millivcpu: Some(4000),
        ram_mib: Some(8192),
        disk_gib: Some(100),
        public_ip: Some(2),
        etag: Some("\"quota-defaults-v2\"".into()),
    };
    let encoded = serde_json::to_value(&response).unwrap();
    assert_eq!(
        encoded,
        json!({"millivcpu": 4000, "ram_mib": 8192, "disk_gib": 100, "public_ip": 2, "etag": "\"quota-defaults-v2\""})
    );
    assert_eq!(
        serde_json::from_value::<QuotaDefaults>(encoded.clone()).unwrap(),
        response
    );
    // No property is required; caps may be omitted or reset to null, while
    // etag is non-nullable when present.
    assert!(serde_json::from_value::<QuotaDefaults>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<QuotaDefaults>(json!({
            "millivcpu": null, "ram_mib": null, "disk_gib": null, "public_ip": null
        }))
        .is_ok()
    );
    for (field, invalid) in [
        ("millivcpu", json!("4000")),
        ("ram_mib", json!(8.5)),
        ("disk_gib", json!(true)),
        ("public_ip", json!("two")),
        ("etag", json!(null)),
        ("etag", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<QuotaDefaults>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn set_quota_defaults_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 412, 422, 429, 503 and
    // a default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 409, 422 and 429 only.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller lacks the admin role (T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 409: CONFLICT, e.g. another administrator changed the defaults while
    // this request was in flight.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some(
        "The quota defaults changed while this request was in flight; re-read the current values and retry.".into(),
    );
    // 422: QUOTA_EXCEEDED, the request is well formed but the new default
    // cap breaks a rule.
    let mut unprocessable = Problem::new(
        "https://nephos.dev/problems/quota-exceeded",
        "Quota Exceeded",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::QuotaExceeded,
    );
    unprocessable.detail = Some(
        "The default cap cannot be below capacity already committed to running workloads.".into(),
    );
    // 429: RATE_LIMITED with a retry hint.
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "CONFLICT", "detail": "The quota defaults changed while this request was in flight; re-read the current values and retry."}),
        ),
        (
            unprocessable,
            json!({"type": "https://nephos.dev/problems/quota-exceeded", "title": "Quota Exceeded", "status": 422, "code": "QUOTA_EXCEEDED", "detail": "The default cap cannot be below capacity already committed to running workloads."}),
        ),
        (
            rate_limited,
            json!({"type": "https://nephos.dev/problems/rate-limited", "title": "Rate Limited", "status": 429, "code": "RATE_LIMITED", "retry_after_s": 30}),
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
            ("status", json!("invalid")),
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
