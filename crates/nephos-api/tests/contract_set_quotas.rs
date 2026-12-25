//! Verify setQuotas request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::de::{Error as _, Visitor};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;
use std::fmt;

// PATCH /projects/{project}/quotas ("Set the project's caps") carries the
// project id as a required UUID path parameter (components/parameters/ProjectId)
// and an optional If-Match header (components/parameters/IfMatch) for
// optimistic concurrency. The requestBody is required and sent as
// application/merge-patch+json with the QuotaCaps schema. The role floor is
// owner (x-min-role) and the operation is a write (x-write: true).
struct SetQuotasRequest {
    method: Method,
    path: String,
    headers: SetQuotasHeaders,
    body: QuotaCaps,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SetQuotasHeaders {
    #[serde(
        rename = "If-Match",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    if_match: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

// The project path parameter is a string in uuid format
// (components/parameters/ProjectId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct ProjectId(String);

impl Serialize for ProjectId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ProjectId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("project must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template: {"project": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SetQuotasPath {
    project: ProjectId,
}

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

// QuotaCaps is the merge-patch request body of setQuotas. All four properties
// are contract-nullable integers with minimum 0: an explicit null removes the
// project's own cap (falling back to the cluster default) and 0 allows none.
// No property is required, so an empty object is a valid merge patch; the
// mirror accepts null and omission alike and decodes both to None.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaCaps {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    millivcpu: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ram_mib: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    disk_gib: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    public_ip: Option<i64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaResource {
    Millivcpu,
    RamMib,
    DiskGib,
    PublicIp,
    Orbs,
    Sparks,
    Cubes,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaSource {
    Project,
    ClusterDefault,
    None,
}

// QuotaLine.cap is required but contract-nullable (null = unlimited, 0 =
// none allowed, D-90). A plain Option field would also accept a missing
// field, because serde turns a missing field's deserialize_option call into
// visit_none, so the mirror wraps it in a type that deserializes through
// deserialize_any instead: the field must be present and its value must be
// an integer or null.
#[derive(Debug, PartialEq)]
struct NullableCap(Option<i64>);

impl Serialize for NullableCap {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match &self.0 {
            Some(value) => serializer.serialize_some(value),
            None => serializer.serialize_none(),
        }
    }
}

impl<'de> Deserialize<'de> for NullableCap {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        deserializer.deserialize_any(NullableCapVisitor)
    }
}

struct NullableCapVisitor;

impl<'de> Visitor<'de> for NullableCapVisitor {
    type Value = NullableCap;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("an integer or null")
    }

    fn visit_unit<E>(self) -> Result<Self::Value, E>
    where
        E: serde::de::Error,
    {
        Ok(NullableCap(None))
    }

    fn visit_i64<E>(self, value: i64) -> Result<Self::Value, E>
    where
        E: serde::de::Error,
    {
        Ok(NullableCap(Some(value)))
    }

    fn visit_u64<E>(self, value: u64) -> Result<Self::Value, E>
    where
        E: serde::de::Error,
    {
        Ok(NullableCap(Some(
            i64::try_from(value).map_err(serde::de::Error::custom)?,
        )))
    }
}

// QuotaLine: resource, used, cap and source are all required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaLine {
    resource: QuotaResource,
    used: i64,
    cap: NullableCap,
    source: QuotaSource,
}

// Quotas: the 200 response body. project_id and lines are required; etag is
// a readOnly optional non-nullable string that the next write sends back in
// If-Match. The 200 response also carries an ETag header, which is not part
// of the Quotas schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Quotas {
    project_id: String,
    lines: Vec<QuotaLine>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

fn quota_caps() -> QuotaCaps {
    QuotaCaps {
        millivcpu: Some(4000),
        ram_mib: Some(8192),
        disk_gib: Some(100),
        public_ip: Some(2),
    }
}

// Synthetic usage against the caps just set: the four cap resources come from
// the project; orbs, sparks and cubes are dashboard counts with no cap (O13,
// M2.14), so their cap is null and their source is none.
fn quotas() -> Quotas {
    Quotas {
        project_id: PROJECT_EXAMPLE.into(),
        lines: vec![
            QuotaLine {
                resource: QuotaResource::Millivcpu,
                used: 2500,
                cap: NullableCap(Some(4000)),
                source: QuotaSource::Project,
            },
            QuotaLine {
                resource: QuotaResource::RamMib,
                used: 6144,
                cap: NullableCap(Some(8192)),
                source: QuotaSource::Project,
            },
            QuotaLine {
                resource: QuotaResource::DiskGib,
                used: 40,
                cap: NullableCap(Some(100)),
                source: QuotaSource::Project,
            },
            QuotaLine {
                resource: QuotaResource::PublicIp,
                used: 1,
                cap: NullableCap(Some(2)),
                source: QuotaSource::Project,
            },
            QuotaLine {
                resource: QuotaResource::Orbs,
                used: 3,
                cap: NullableCap(None),
                source: QuotaSource::None,
            },
            QuotaLine {
                resource: QuotaResource::Sparks,
                used: 0,
                cap: NullableCap(None),
                source: QuotaSource::None,
            },
            QuotaLine {
                resource: QuotaResource::Cubes,
                used: 1,
                cap: NullableCap(None),
                source: QuotaSource::None,
            },
        ],
        etag: Some("\"quotas-0193e0a4\"".into()),
    }
}

#[test]
fn set_quotas_request_matches_contract() {
    let path_params = SetQuotasPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let request = SetQuotasRequest {
        method: Method::PATCH,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/quotas"),
        headers: SetQuotasHeaders {
            if_match: Some("\"quotas-0193e0a4\"".into()),
        },
        body: quota_caps(),
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/quotas"
    );
    // The rendered path carries the typed project parameter under the /api/v1 prefix.
    assert!(request.path.starts_with("/api/v1/projects/"));
    assert!(
        request
            .path
            .ends_with(&format!("{}/quotas", path_params.project.0))
    );

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"quotas-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<SetQuotasHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(SetQuotasHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<SetQuotasHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<SetQuotasHeaders>(json!({"If-Match": null})).is_err());
    assert!(serde_json::from_value::<SetQuotasHeaders>(json!({"If-Match": 42})).is_err());

    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({
            "millivcpu": 4000,
            "ram_mib": 8192,
            "disk_gib": 100,
            "public_ip": 2
        })
    );
    assert_eq!(
        serde_json::from_value::<QuotaCaps>(body.clone()).unwrap(),
        request.body
    );
    // No QuotaCaps property is required: an empty merge patch is valid and
    // the body itself must be an object.
    assert!(serde_json::from_value::<QuotaCaps>(json!({})).is_ok());
    assert!(serde_json::from_value::<QuotaCaps>(json!(null)).is_err());
    // An explicit null removes the project's own cap (RFC 7396 reset);
    // omitted and null both decode to None in the mirror.
    let cleared = serde_json::from_value::<QuotaCaps>(json!({"millivcpu": null})).unwrap();
    assert_eq!(cleared.millivcpu, None);
    assert_eq!(cleared.ram_mib, None);
    let empty = QuotaCaps {
        millivcpu: None,
        ram_mib: None,
        disk_gib: None,
        public_ip: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<QuotaCaps>(serde_json::to_value(&empty).unwrap()).unwrap(),
        empty
    );
    // Invalid types are rejected for every field; only integers or null pass.
    for (field, invalid) in [
        ("millivcpu", json!("4000")),
        ("millivcpu", json!(42.5)),
        ("millivcpu", json!(true)),
        ("ram_mib", json!("8192")),
        ("ram_mib", json!(false)),
        ("disk_gib", json!("100")),
        ("disk_gib", json!(42.5)),
        ("public_ip", json!("2")),
        ("public_ip", json!([])),
    ] {
        assert!(
            serde_json::from_value::<QuotaCaps>(json!({field: invalid})).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn set_quotas_path_parameter_matches_contract() {
    let path_params = SetQuotasPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<SetQuotasPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<SetQuotasPath>(missing).is_err());
    // Only a UUID string is a valid project id; wrong types and malformed ids fail.
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        let mut value = encoded.clone();
        value["project"] = invalid.clone();
        assert!(
            serde_json::from_value::<SetQuotasPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<SetQuotasPath>(json!(null)).is_err());
}

#[test]
fn set_quotas_success_response_matches_contract() {
    // The 200 response carries the updated Quotas and a fresh ETag header
    // (a strong ETag quoted string), which the next write sends back as
    // If-Match.
    let fixture = quotas();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "project_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
            "lines": [
                {"resource": "millivcpu", "used": 2500, "cap": 4000, "source": "project"},
                {"resource": "ram_mib", "used": 6144, "cap": 8192, "source": "project"},
                {"resource": "disk_gib", "used": 40, "cap": 100, "source": "project"},
                {"resource": "public_ip", "used": 1, "cap": 2, "source": "project"},
                {"resource": "orbs", "used": 3, "cap": null, "source": "none"},
                {"resource": "sparks", "used": 0, "cap": null, "source": "none"},
                {"resource": "cubes", "used": 1, "cap": null, "source": "none"}
            ],
            "etag": "\"quotas-0193e0a4\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Quotas>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

    // Required fields: project_id and lines.
    for field in ["project_id", "lines"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Quotas>(missing).is_err(),
            "missing {field}"
        );
    }
    // QuotaLine: resource, used, cap and source are all required.
    for field in ["resource", "used", "cap", "source"] {
        let mut missing = encoded.clone();
        missing["lines"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Quotas>(missing).is_err(),
            "missing lines[0].{field}"
        );
    }
    // A minimal representation keeps only the required fields.
    let minimal = Quotas {
        project_id: PROJECT_EXAMPLE.into(),
        lines: vec![],
        etag: None,
    };
    assert_eq!(
        serde_json::to_value(&minimal).unwrap(),
        json!({"project_id": PROJECT_EXAMPLE, "lines": []})
    );
    assert_eq!(
        serde_json::from_value::<Quotas>(serde_json::to_value(&minimal).unwrap()).unwrap(),
        minimal
    );
    // cap is contract-nullable: null means unlimited (D-90) and round-trips.
    let unlimited = Quotas {
        project_id: PROJECT_EXAMPLE.into(),
        lines: vec![QuotaLine {
            resource: QuotaResource::Millivcpu,
            used: 2500,
            cap: NullableCap(None),
            source: QuotaSource::Project,
        }],
        etag: None,
    };
    assert_eq!(
        serde_json::to_value(&unlimited).unwrap(),
        json!({
            "project_id": PROJECT_EXAMPLE,
            "lines": [{"resource": "millivcpu", "used": 2500, "cap": null, "source": "project"}]
        })
    );
    assert_eq!(
        serde_json::from_value::<Quotas>(serde_json::to_value(&unlimited).unwrap()).unwrap(),
        unlimited
    );
    // etag is a readOnly non-nullable string and rejects null.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Quotas>(null_etag).is_err());
    // Invalid types are rejected for the top-level fields.
    for (field, invalid) in [
        ("project_id", json!(42)),
        ("lines", json!("not-an-array")),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Quotas>(value).is_err(),
            "invalid {field}"
        );
    }
    // Invalid types are rejected for every QuotaLine field, and the enums
    // only accept the values the contract declares.
    for (field, invalid) in [
        ("resource", json!("not-a-resource")),
        ("used", json!(false)),
        ("used", json!("2500")),
        ("cap", json!("4000")),
        ("source", json!("admin")),
    ] {
        let mut value = encoded.clone();
        value["lines"][0][field] = invalid;
        assert!(
            serde_json::from_value::<Quotas>(value).is_err(),
            "invalid lines[0].{field}"
        );
    }
    // Every declared enum value round-trips.
    for resource in [
        "millivcpu",
        "ram_mib",
        "disk_gib",
        "public_ip",
        "orbs",
        "sparks",
        "cubes",
    ] {
        assert!(serde_json::from_value::<QuotaResource>(json!(resource)).is_ok());
    }
    for source in ["project", "cluster_default", "none"] {
        assert!(serde_json::from_value::<QuotaSource>(json!(source)).is_ok());
    }

    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(keys, ["etag", "lines", "project_id"]);
    let mut line_keys: Vec<&str> = encoded["lines"][0]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    line_keys.sort();
    assert_eq!(line_keys, ["cap", "resource", "source", "used"]);
}

#[test]
fn set_quotas_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 412, 422, 429, 503 and
    // a default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 404, 409, 422 and 429 only.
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
    // 403: PERMISSION_DENIED because the caller is below the owner role floor (T11).
    let forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    // 404: NOT_FOUND also covers projects the caller may not see, so ids
    // don't leak (T12).
    let not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    // 409: the Conflict response also allows CONFLICT for a write that
    // collides with the project's current state.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("The requested caps conflict with the project's current state.".into());
    // 422: the request is well formed but breaks a rule; QUOTA_EXCEEDED is
    // one of the codes declared for the Unprocessable response and violations
    // lists each field problem (C9).
    let mut unprocessable = Problem::new(
        "https://nephos.dev/problems/quota-exceeded",
        "Quota Exceeded",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::QuotaExceeded,
    );
    unprocessable.violations = Some(vec![Violation {
        field: Some("/millivcpu".into()),
        code: ErrorCode::QuotaExceeded,
        message: "The requested cap is below the current usage.".into(),
        limit: Some(serde_json::Number::from(4000)),
        requested: Some(serde_json::Number::from(1000)),
        used: Some(serde_json::Number::from(2500)),
    }]);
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
                "code": "NOT_FOUND"
            }),
        ),
        (
            conflict,
            json!({
                "type": "https://nephos.dev/problems/conflict",
                "title": "Conflict",
                "status": 409,
                "code": "CONFLICT",
                "detail": "The requested caps conflict with the project's current state."
            }),
        ),
        (
            unprocessable,
            json!({
                "type": "https://nephos.dev/problems/quota-exceeded",
                "title": "Quota Exceeded",
                "status": 422,
                "code": "QUOTA_EXCEEDED",
                "violations": [
                    {
                        "field": "/millivcpu",
                        "code": "QUOTA_EXCEEDED",
                        "message": "The requested cap is below the current usage.",
                        "limit": 4000,
                        "requested": 1000,
                        "used": 2500
                    }
                ]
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

        // Problem required fields: type, title, status and code.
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
}
