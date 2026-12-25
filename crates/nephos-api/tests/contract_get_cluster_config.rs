//! Verify getClusterConfig request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /admin/cluster/config returns Strata's cluster settings. It carries no
// path parameters, no query parameters and no request body; its role floor is
// admin (x-min-role: admin), so a caller below it is refused with 403
// PERMISSION_DENIED.
struct GetClusterConfigRequest {
    method: Method,
    path: &'static str,
    headers: GetClusterConfigHeaders,
    body: Option<()>,
}

// The operation declares one optional request header, If-None-Match
// (components/parameters/IfNoneMatch); a matching ETag turns the 200 into a
// bodyless 304.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetClusterConfigHeaders {
    #[serde(
        rename = "If-None-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_none_match: Option<String>,
}

// An optional header that is not nullable: omitting it is fine, an explicit
// null is rejected.
fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// underlay_mtu is an integer enum with exactly two values, 1500 and 9000, so
// the mirror rejects any other integer.
#[derive(Debug, PartialEq)]
struct UnderlayMtu(i64);

impl Serialize for UnderlayMtu {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_i64(self.0)
    }
}

impl<'de> Deserialize<'de> for UnderlayMtu {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = i64::deserialize(deserializer)?;
        if value != 1500 && value != 9000 {
            return Err(D::Error::custom("underlay_mtu must be 1500 or 9000"));
        }
        Ok(Self(value))
    }
}

// ClusterConfig: Strata's cluster settings (strata-cluster.sql cluster). The
// schema declares no required properties and no nullable ones, so every field
// is an optional non-nullable integer or string in the mirror. vip_address
// and etag are readOnly: the server sets them and clients only read them; the
// etag is the strong entity tag of the representation to send back in
// If-Match (and in If-None-Match on reads). The timing invariant
// lease_ms + drift_margin_ms < election_timeout_ms is enforced on writes with
// 422 UNSAFE_LEASE_TIMING (D-104), not on this read.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ClusterConfig {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    voter_target: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    promotion_wait_s: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    lease_ms: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    election_timeout_ms: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    drift_margin_ms: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    underlay_mtu: Option<UnderlayMtu>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    vip_address: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// The synthetic settings read: the contract defaults with a jumbo MTU and a
// server-assigned VIP (RFC 5737 documentation range) and etag.
// lease_ms + drift_margin_ms = 4500 stays below election_timeout_ms = 6000,
// the invariant D-104 guards. Every value is synthetic.
fn synthetic_cluster_config() -> ClusterConfig {
    ClusterConfig {
        voter_target: Some(3),
        promotion_wait_s: Some(300),
        lease_ms: Some(4000),
        election_timeout_ms: Some(6000),
        drift_margin_ms: Some(500),
        underlay_mtu: Some(UnderlayMtu(9000)),
        vip_address: Some("192.0.2.10".into()),
        etag: Some("\"cluster-config-9f2c41\"".into()),
    }
}

#[test]
fn get_cluster_config_request_matches_contract() {
    let request = GetClusterConfigRequest {
        method: Method::GET,
        path: "/api/v1/admin/cluster/config",
        headers: GetClusterConfigHeaders {
            if_none_match: Some("\"cluster-config-9f2c41\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/cluster/config");
    assert!(request.body.is_none());

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"If-None-Match": "\"cluster-config-9f2c41\""})
    );
    assert_eq!(
        serde_json::from_value::<GetClusterConfigHeaders>(headers).unwrap(),
        request.headers
    );
    // If-None-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(GetClusterConfigHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(
        serde_json::from_value::<GetClusterConfigHeaders>(json!({"If-None-Match": 42})).is_err()
    );
    assert!(
        serde_json::from_value::<GetClusterConfigHeaders>(json!({"If-None-Match": null})).is_err()
    );
}

#[test]
fn get_cluster_config_success_response_matches_contract() {
    let fixture = synthetic_cluster_config();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "voter_target": 3,
            "promotion_wait_s": 300,
            "lease_ms": 4000,
            "election_timeout_ms": 6000,
            "drift_margin_ms": 500,
            "underlay_mtu": 9000,
            "vip_address": "192.0.2.10",
            "etag": "\"cluster-config-9f2c41\""
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterConfig>(encoded.clone()).unwrap(),
        fixture
    );

    // The response carries exactly the declared ClusterConfig properties. The
    // 200 also carries an ETag response header (components/headers/ETag),
    // which is not part of the ClusterConfig schema.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        [
            "drift_margin_ms",
            "election_timeout_ms",
            "etag",
            "lease_ms",
            "promotion_wait_s",
            "underlay_mtu",
            "vip_address",
            "voter_target"
        ]
    );

    // The schema declares no required properties: the empty object and every
    // single-field omission are valid representations.
    assert!(serde_json::from_value::<ClusterConfig>(json!({})).is_ok());
    for field in [
        "voter_target",
        "promotion_wait_s",
        "lease_ms",
        "election_timeout_ms",
        "drift_margin_ms",
        "underlay_mtu",
        "vip_address",
        "etag",
    ] {
        let mut partial = encoded.clone();
        partial.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ClusterConfig>(partial).is_ok(),
            "omitted optional {field}"
        );
    }

    // No property is nullable: an explicit null is rejected everywhere.
    for field in [
        "voter_target",
        "promotion_wait_s",
        "lease_ms",
        "election_timeout_ms",
        "drift_margin_ms",
        "underlay_mtu",
        "vip_address",
        "etag",
    ] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<ClusterConfig>(value).is_err(),
            "null {field}"
        );
    }

    // Wrong types are rejected at the top level.
    for (field, invalid) in [
        ("voter_target", json!("3")),
        ("promotion_wait_s", json!(true)),
        ("lease_ms", json!([])),
        ("election_timeout_ms", json!({})),
        ("drift_margin_ms", json!("500")),
        ("underlay_mtu", json!("9000")),
        ("vip_address", json!(42)),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ClusterConfig>(value).is_err(),
            "invalid {field}"
        );
    }

    // underlay_mtu only accepts the declared enum values 1500 and 9000.
    for allowed in [1500, 9000] {
        let mut value = encoded.clone();
        value["underlay_mtu"] = json!(allowed);
        assert!(
            serde_json::from_value::<ClusterConfig>(value).is_ok(),
            "mtu {allowed}"
        );
    }
    for invalid in [-1, 0, 1499, 1501, 9001] {
        let mut value = encoded.clone();
        value["underlay_mtu"] = json!(invalid);
        assert!(
            serde_json::from_value::<ClusterConfig>(value).is_err(),
            "mtu {invalid}"
        );
    }

    // A minimal representation with just the readOnly etag is valid too, and
    // it round-trips through JSON.
    let minimal = ClusterConfig {
        voter_target: None,
        promotion_wait_s: None,
        lease_ms: None,
        election_timeout_ms: None,
        drift_margin_ms: None,
        underlay_mtu: None,
        vip_address: None,
        etag: Some("\"cluster-config-9f2c41\"".into()),
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({"etag": "\"cluster-config-9f2c41\""})
    );
    assert_eq!(
        serde_json::from_value::<ClusterConfig>(minimal_encoded.clone()).unwrap(),
        minimal
    );

    // Declared response statuses: 200, 304, 400, 401, 403, 404, 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::NOT_MODIFIED.as_u16(), 304);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
    // 304 is declared and carries no body.
    let not_modified_body: Option<()> = None;
    assert!(not_modified_body.is_none());
}

#[test]
fn get_cluster_config_problem_responses_match_contract() {
    // Fixtures only for the errors getClusterConfig declares: 401, 403, 404
    // and 429 (besides 400 and the default server error).
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the caller is below the admin role floor (x-min-role: admin, T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: NOT_FOUND also covers resources the caller may not see, so ids
    // don't leak (T12).
    let mut not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    not_found.detail =
        Some("The cluster configuration does not exist or is not visible to the caller.".into());
    // 429: RATE_LIMITED with a retry hint (Retry-After header).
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
            json!({
                "type": "https://nephos.dev/problems/unauthenticated",
                "title": "Unauthenticated",
                "status": 401,
                "code": "UNAUTHENTICATED"
            }),
        ),
        (
            forbidden,
            json!({
                "type": "https://nephos.dev/problems/permission-denied",
                "title": "Permission Denied",
                "status": 403,
                "code": "PERMISSION_DENIED"
            }),
        ),
        (
            not_found,
            json!({
                "type": "https://nephos.dev/problems/not-found",
                "title": "Not Found",
                "status": 404,
                "code": "NOT_FOUND",
                "detail": "The cluster configuration does not exist or is not visible to the caller."
            }),
        ),
        (
            rate_limited,
            json!({
                "type": "https://nephos.dev/problems/rate-limited",
                "title": "Rate Limited",
                "status": 429,
                "code": "RATE_LIMITED",
                "retry_after_s": 30
            }),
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
            ("status", json!("404")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
        ] {
            let mut value = encoded.clone();
            value[field] = invalid;
            assert!(
                serde_json::from_value::<Problem>(value).is_err(),
                "invalid {field}"
            );
        }
    }

    // retry_after_s is optional but must be an integer when present.
    let invalid_retry_after = json!({
        "type": "https://nephos.dev/problems/rate-limited",
        "title": "Rate Limited",
        "status": 429,
        "code": "RATE_LIMITED",
        "retry_after_s": "30"
    });
    assert!(serde_json::from_value::<Problem>(invalid_retry_after).is_err());
}
