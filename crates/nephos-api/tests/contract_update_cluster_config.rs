//! Verify updateClusterConfig request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// PATCH /admin/cluster/config ("Change Strata's cluster settings") carries no
// path and no query parameters; the only declared request header is the
// optional If-Match (components/parameters/IfMatch) for optimistic
// concurrency, and the requestBody is required and sent as
// application/merge-patch+json with the ClusterConfig schema. The role floor is
// admin (x-min-role: admin) and the operation is a write (x-write: true).
// Nephos validates the timing invariant and Strata validates it again: 422
// UNSAFE_LEASE_TIMING unless lease_ms + drift_margin_ms < election_timeout_ms
// (D-104). The change is written as a Strata-owned Raft entry.
struct UpdateClusterConfigRequest {
    method: Method,
    path: &'static str,
    headers: UpdateClusterConfigHeaders,
    body: ClusterConfig,
}

// The operation declares one optional request header, If-Match
// (components/parameters/IfMatch): the ETag from a previous read; the write
// fails with 412 when the resource changed since (optimistic concurrency).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateClusterConfigHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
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
// schema backs both the merge-patch request body and the 200 response, and it
// declares no required properties and no nullable ones, so every field is an
// optional non-nullable integer or string in the mirror. vip_address and etag
// are readOnly: the server sets them and clients only read them; the etag is
// the strong entity tag of the representation to send back in If-Match.
// Omitted merge-patch fields stay unchanged. The timing invariant
// lease_ms + drift_margin_ms < election_timeout_ms is enforced with 422
// UNSAFE_LEASE_TIMING (D-104).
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

// The synthetic merge patch: lower the lease, raise the drift margin and move
// to a jumbo MTU. The readOnly vip_address and etag stay unset because the
// server assigns them. 3500 + 600 = 4100 stays below election_timeout_ms =
// 6000, the invariant D-104 guards. Every value is synthetic.
fn synthetic_cluster_config_patch() -> ClusterConfig {
    ClusterConfig {
        voter_target: None,
        promotion_wait_s: None,
        lease_ms: Some(3500),
        election_timeout_ms: None,
        drift_margin_ms: Some(600),
        underlay_mtu: Some(UnderlayMtu(9000)),
        vip_address: None,
        etag: None,
    }
}

// The synthetic settings the 200 response returns after the write: the patched
// values, the untouched fields and a fresh readOnly etag.
fn synthetic_cluster_config_response() -> ClusterConfig {
    ClusterConfig {
        voter_target: Some(3),
        promotion_wait_s: Some(300),
        lease_ms: Some(3500),
        election_timeout_ms: Some(6000),
        drift_margin_ms: Some(600),
        underlay_mtu: Some(UnderlayMtu(9000)),
        vip_address: Some("192.0.2.10".into()),
        etag: Some("\"cluster-config-b71c48\"".into()),
    }
}

#[test]
fn update_cluster_config_request_matches_contract() {
    let request = UpdateClusterConfigRequest {
        method: Method::PATCH,
        path: "/api/v1/admin/cluster/config",
        headers: UpdateClusterConfigHeaders {
            if_match: Some("\"cluster-config-5a8e02\"".into()),
        },
        body: synthetic_cluster_config_patch(),
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, "/api/v1/admin/cluster/config");

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"cluster-config-5a8e02\""}));
    assert_eq!(
        serde_json::from_value::<UpdateClusterConfigHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(UpdateClusterConfigHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<UpdateClusterConfigHeaders>(json!({})).is_ok());
    assert!(
        serde_json::from_value::<UpdateClusterConfigHeaders>(json!({"If-Match": null})).is_err()
    );
    assert!(serde_json::from_value::<UpdateClusterConfigHeaders>(json!({"If-Match": 42})).is_err());

    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({"lease_ms": 3500, "drift_margin_ms": 600, "underlay_mtu": 9000})
    );
    assert_eq!(
        serde_json::from_value::<ClusterConfig>(body).unwrap(),
        request.body
    );
    // The requestBody is required and must be an object. The schema declares
    // no required properties: an empty merge patch is valid and every omitted
    // field stays unchanged.
    assert!(serde_json::from_value::<ClusterConfig>(json!({})).is_ok());
    assert!(serde_json::from_value::<ClusterConfig>(json!(null)).is_err());
    assert!(serde_json::from_value::<ClusterConfig>(json!(42)).is_err());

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
        assert!(
            serde_json::from_value::<ClusterConfig>(json!({ field: json!(null) })).is_err(),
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
        assert!(
            serde_json::from_value::<ClusterConfig>(json!({ field: invalid })).is_err(),
            "invalid {field}"
        );
    }

    // underlay_mtu only accepts the declared enum values 1500 and 9000.
    for allowed in [1500, 9000] {
        assert!(
            serde_json::from_value::<ClusterConfig>(json!({"underlay_mtu": allowed})).is_ok(),
            "mtu {allowed}"
        );
    }
    for invalid in [-1, 0, 1499, 1501, 9001] {
        assert!(
            serde_json::from_value::<ClusterConfig>(json!({"underlay_mtu": invalid})).is_err(),
            "mtu {invalid}"
        );
    }
}

#[test]
fn update_cluster_config_success_response_matches_contract() {
    // The 200 response carries the updated ClusterConfig and a fresh ETag
    // response header (components/headers/ETag), which the next write sends
    // back as If-Match. The header is separate from the schema body.
    let fixture = synthetic_cluster_config_response();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "voter_target": 3,
            "promotion_wait_s": 300,
            "lease_ms": 3500,
            "election_timeout_ms": 6000,
            "drift_margin_ms": 600,
            "underlay_mtu": 9000,
            "vip_address": "192.0.2.10",
            "etag": "\"cluster-config-b71c48\""
        })
    );
    assert_eq!(
        serde_json::from_value::<ClusterConfig>(encoded.clone()).unwrap(),
        fixture
    );

    // The response carries exactly the declared ClusterConfig properties.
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

    // The returned representation keeps the D-104 invariant.
    assert!(
        fixture.lease_ms.unwrap() + fixture.drift_margin_ms.unwrap()
            < fixture.election_timeout_ms.unwrap()
    );
}

#[test]
fn update_cluster_config_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 412, 422, 429, 503 and
    // a default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 409, 422 and 429 only.
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::CONFLICT.as_u16(), 409);
    assert_eq!(StatusCode::PRECONDITION_FAILED.as_u16(), 412);
    assert_eq!(StatusCode::UNPROCESSABLE_ENTITY.as_u16(), 422);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
    assert_eq!(StatusCode::SERVICE_UNAVAILABLE.as_u16(), 503);

    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller is below the admin role floor
    // (x-min-role: admin, T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 409: CONFLICT is one of the codes declared for the Conflict response;
    // the cluster configuration changed while the Raft write was in flight.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some(
        "The cluster configuration changed while the write was in flight; re-read and retry."
            .into(),
    );
    // 422: UNSAFE_LEASE_TIMING, the rule this operation's description declares
    // (D-104): lease_ms + drift_margin_ms must stay below election_timeout_ms.
    let mut unprocessable = Problem::new(
        "https://nephos.dev/problems/unsafe-lease-timing",
        "Unsafe Lease Timing",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::UnsafeLeaseTiming,
    );
    unprocessable.detail =
        Some("lease_ms + drift_margin_ms must stay below election_timeout_ms (D-104).".into());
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
            conflict,
            json!({
                "type": "https://nephos.dev/problems/conflict",
                "title": "Conflict",
                "status": 409,
                "code": "CONFLICT",
                "detail": "The cluster configuration changed while the write was in flight; re-read and retry."
            }),
        ),
        (
            unprocessable,
            json!({
                "type": "https://nephos.dev/problems/unsafe-lease-timing",
                "title": "Unsafe Lease Timing",
                "status": 422,
                "code": "UNSAFE_LEASE_TIMING",
                "detail": "lease_ms + drift_margin_ms must stay below election_timeout_ms (D-104)."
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
            ("status", json!("invalid")),
            ("code", json!("NOT_A_CODE")),
            ("code", json!(42)),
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
