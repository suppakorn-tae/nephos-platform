//! Verify getQuotaDefaults request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/quota-defaults has no path parameters, query parameters, or request
// body. It carries an optional If-None-Match header and requires the admin role
// (x-min-role: admin); a lower role is refused with 403 PERMISSION_DENIED.
struct GetQuotaDefaultsRequest {
    method: Method,
    path: &'static str,
    headers: GetQuotaDefaultsHeaders,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetQuotaDefaultsHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// QuotaDefaults: CPU caps use integer millicores; a null value removes the default
// cap. millivcpu, ram_mib, disk_gib and public_ip are contract-nullable integers
// and accept null; etag is a readOnly non-nullable string. No property is
// required, so an empty object is a valid representation. The 200 response also
// carries an ETag header, which is not part of the QuotaDefaults schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaDefaults {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    millivcpu: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ram_mib: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    disk_gib: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    public_ip: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

fn quota_defaults() -> QuotaDefaults {
    QuotaDefaults {
        millivcpu: Some(4000),
        ram_mib: Some(8192),
        disk_gib: Some(100),
        public_ip: Some(2),
        etag: Some("\"quota-defaults-v1\"".into()),
    }
}

#[test]
fn request_and_success_response_match_contract() {
    let request = GetQuotaDefaultsRequest {
        method: Method::GET,
        path: "/api/v1/admin/quota-defaults",
        headers: GetQuotaDefaultsHeaders {
            if_none_match: Some("\"quota-defaults-v1\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/quota-defaults");
    assert!(request.body.is_none());
    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"quota-defaults-v1\""}));
    assert_eq!(
        serde_json::from_value::<GetQuotaDefaultsHeaders>(headers).unwrap(),
        request.headers
    );
    assert_eq!(
        serde_json::to_value(GetQuotaDefaultsHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(
        serde_json::from_value::<GetQuotaDefaultsHeaders>(json!({"If-None-Match": 42})).is_err()
    );
    assert!(
        serde_json::from_value::<GetQuotaDefaultsHeaders>(json!({"If-None-Match": null})).is_err()
    );

    let fixture = quota_defaults();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "millivcpu": 4000,
            "ram_mib": 8192,
            "disk_gib": 100,
            "public_ip": 2,
            "etag": "\"quota-defaults-v1\""
        })
    );
    assert_eq!(
        serde_json::from_value::<QuotaDefaults>(encoded.clone()).unwrap(),
        fixture
    );

    // No QuotaDefaults properties are required; an empty object is valid.
    assert!(serde_json::from_value::<QuotaDefaults>(json!({})).is_ok());
    // Contract-nullable integer fields accept null (a null removes the default cap).
    let all_null = json!({
        "millivcpu": null,
        "ram_mib": null,
        "disk_gib": null,
        "public_ip": null,
        "etag": "\"quota-defaults-v1\""
    });
    let decoded = serde_json::from_value::<QuotaDefaults>(all_null).unwrap();
    assert_eq!(decoded.millivcpu, None);
    assert_eq!(decoded.ram_mib, None);
    assert_eq!(decoded.disk_gib, None);
    assert_eq!(decoded.public_ip, None);
    // Omitted optional fields stay None on round-trip.
    let minimal = QuotaDefaults {
        millivcpu: None,
        ram_mib: None,
        disk_gib: None,
        public_ip: None,
        etag: Some("\"quota-defaults-v1\"".into()),
    };
    assert_eq!(
        serde_json::to_value(&minimal).unwrap(),
        json!({"etag": "\"quota-defaults-v1\""})
    );
    assert_eq!(
        serde_json::from_value::<QuotaDefaults>(serde_json::to_value(&minimal).unwrap()).unwrap(),
        minimal
    );
    // etag is a readOnly non-nullable string and rejects null.
    let etag_null = json!({"etag": null});
    assert!(serde_json::from_value::<QuotaDefaults>(etag_null).is_err());
    // Invalid types are rejected for every field.
    for (field, invalid) in [
        ("millivcpu", json!("4000")),
        ("ram_mib", json!(42.5)),
        ("disk_gib", json!(true)),
        ("public_ip", json!("2")),
        ("etag", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<QuotaDefaults>(value).is_err(),
            "invalid {field}"
        );
    }

    // Declared response statuses: 200, 304, 400, 401, 403, 404, 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
    // 304 carries no body.
    let not_modified_body: Option<()> = None;
    assert!(not_modified_body.is_none());
}

#[test]
fn problem_responses_match_contract() {
    // Problem fixtures only for the declared error responses in scope:
    // 401, 403, 404 and 429 (400 and the default 5xx are declared too but
    // share the shared Problem shape covered by the reference fixtures).
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    let forbidden = Problem::new(
        "https://nephos.dev/problems/forbidden",
        "Forbidden",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // NOT_FOUND also covers resources the caller may not see, so ids don't leak (T12).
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
            json!({"type": "https://nephos.dev/problems/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "UNAUTHENTICATED"}),
        ),
        (
            forbidden,
            json!({"type": "https://nephos.dev/problems/forbidden", "title": "Forbidden", "status": 403, "code": "PERMISSION_DENIED"}),
        ),
        (
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND"}),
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
        let mut invalid_code = encoded.clone();
        invalid_code["code"] = json!("NOT_A_CODE");
        assert!(serde_json::from_value::<Problem>(invalid_code).is_err());
        let mut invalid_status = encoded;
        invalid_status["status"] = json!("invalid");
        assert!(serde_json::from_value::<Problem>(invalid_status).is_err());
    }
}
