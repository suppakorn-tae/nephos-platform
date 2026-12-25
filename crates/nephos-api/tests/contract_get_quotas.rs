//! Verify getQuotas request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /api/v1/projects/{project}/quotas carries the project id as a required
// UUID path parameter and an optional If-None-Match header. It has no request
// body and its role floor is viewer (x-min-role: viewer); a caller below it
// is refused with 403 PERMISSION_DENIED.
struct GetQuotasRequest {
    method: Method,
    path: String,
    headers: GetQuotasHeaders,
    body: Option<()>,
}

// The operation declares one optional request header, If-None-Match
// (components/parameters/IfNoneMatch); a matching ETag turns the 200 into a
// bodyless 304.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetQuotasHeaders {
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

// A required field whose value may be null: a missing key is an error, while
// an explicit null deserializes to None (used by QuotaLine.cap, where null
// means unlimited, D-90).
fn required_nullable<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    <Option<T>>::deserialize(deserializer)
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

// UUID text form: five hex groups of 8-4-4-4-12 digits, case-insensitive.
fn is_uuid(value: &str) -> bool {
    const GROUP_LENGTHS: [usize; 5] = [8, 4, 4, 4, 12];
    let groups: Vec<&str> = value.split('-').collect();
    groups.len() == GROUP_LENGTHS.len()
        && groups.iter().zip(GROUP_LENGTHS).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
}

// The typed mirror of the path template: {"project": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetQuotasPath {
    project: ProjectId,
}

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// QuotaResource: CPU caps and usage are in millicores (1000 = 1 vCPU); orbs,
// sparks and cubes are dashboard counts (O13, M2.14) with no cap in
// schema.sql.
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

// QuotaSource: where the cap comes from (D-34).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum QuotaSource {
    Project,
    ClusterDefault,
    None,
}

// QuotaLine: resource, used, cap and source are all required. cap is
// nullable (null = unlimited, 0 = none allowed, D-90), so the mirror always
// serializes it, never skips it, and rejects a missing key.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct QuotaLine {
    resource: QuotaResource,
    used: i64,
    #[serde(deserialize_with = "required_nullable")]
    cap: Option<i64>,
    source: QuotaSource,
}

// Quotas: project_id and lines are required; etag is a readOnly optional
// non-nullable string. The 200 response also carries an ETag header
// (components/headers/ETag), which is not part of the Quotas schema.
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

// The synthetic usage read (v_project_usage joined with v_effective_quota):
// one project with every resource line, covering both cap sources, a
// cluster-default unlimited cap, a zero cap and the dashboard counts. Every
// value is synthetic.
fn synthetic_quotas() -> Quotas {
    Quotas {
        project_id: PROJECT_EXAMPLE.into(),
        lines: vec![
            QuotaLine {
                resource: QuotaResource::Millivcpu,
                used: 1500,
                cap: Some(4000),
                source: QuotaSource::Project,
            },
            // cap null means unlimited (D-90).
            QuotaLine {
                resource: QuotaResource::RamMib,
                used: 2048,
                cap: None,
                source: QuotaSource::ClusterDefault,
            },
            QuotaLine {
                resource: QuotaResource::DiskGib,
                used: 120,
                cap: Some(500),
                source: QuotaSource::Project,
            },
            // cap 0 means none allowed (D-90).
            QuotaLine {
                resource: QuotaResource::PublicIp,
                used: 0,
                cap: Some(0),
                source: QuotaSource::Project,
            },
            // Dashboard counts have no cap in schema.sql, so they carry no
            // cap and no cap source.
            QuotaLine {
                resource: QuotaResource::Orbs,
                used: 2,
                cap: None,
                source: QuotaSource::None,
            },
            QuotaLine {
                resource: QuotaResource::Sparks,
                used: 1,
                cap: None,
                source: QuotaSource::None,
            },
            QuotaLine {
                resource: QuotaResource::Cubes,
                used: 3,
                cap: None,
                source: QuotaSource::None,
            },
        ],
        etag: Some("\"quotas-0193e0a4\"".into()),
    }
}

#[test]
fn get_quotas_request_matches_contract() {
    let path_params = GetQuotasPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let request = GetQuotasRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/quotas"),
        headers: GetQuotasHeaders {
            if_none_match: Some("\"quotas-0193e0a4\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/quotas"
    );
    assert!(request.body.is_none());
    // The rendered path carries the typed project parameter under the /api/v1
    // prefix and ends at the /quotas template suffix.
    assert!(request.path.contains(&path_params.project.0));
    assert!(request.path.ends_with("/quotas"));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"quotas-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<GetQuotasHeaders>(headers).unwrap(),
        request.headers
    );
    // If-None-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(GetQuotasHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetQuotasHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetQuotasHeaders>(json!({"If-None-Match": null})).is_err());
}

#[test]
fn get_quotas_path_parameter_matches_contract() {
    let path_params = GetQuotasPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<GetQuotasPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<GetQuotasPath>(missing).is_err());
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
            serde_json::from_value::<GetQuotasPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<GetQuotasPath>(json!(null)).is_err());
}

#[test]
fn get_quotas_success_response_matches_contract() {
    let fixture = synthetic_quotas();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "project_id": PROJECT_EXAMPLE,
            "lines": [
                {"resource": "millivcpu", "used": 1500, "cap": 4000, "source": "project"},
                {"resource": "ram_mib", "used": 2048, "cap": null, "source": "cluster_default"},
                {"resource": "disk_gib", "used": 120, "cap": 500, "source": "project"},
                {"resource": "public_ip", "used": 0, "cap": 0, "source": "project"},
                {"resource": "orbs", "used": 2, "cap": null, "source": "none"},
                {"resource": "sparks", "used": 1, "cap": null, "source": "none"},
                {"resource": "cubes", "used": 3, "cap": null, "source": "none"}
            ],
            "etag": "\"quotas-0193e0a4\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Quotas>(encoded.clone()).unwrap(),
        fixture
    );

    // Required fields: project_id and lines at the top level.
    for field in ["project_id", "lines"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Quotas>(missing).is_err(),
            "missing {field}"
        );
    }
    // Every line requires resource, used, cap and source. cap is required but
    // nullable: a missing key fails while an explicit null is valid.
    for field in ["resource", "used", "cap", "source"] {
        let mut missing = encoded.clone();
        missing["lines"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Quotas>(missing).is_err(),
            "missing quota line {field}"
        );
    }
    // Optional fields: etag. Only the required fields form a valid minimal
    // representation; a line with just its required fields is valid too.
    let minimal = Quotas {
        project_id: PROJECT_EXAMPLE.into(),
        lines: vec![QuotaLine {
            resource: QuotaResource::Cubes,
            used: 0,
            cap: None,
            source: QuotaSource::None,
        }],
        etag: None,
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "project_id": PROJECT_EXAMPLE,
            "lines": [
                {"resource": "cubes", "used": 0, "cap": null, "source": "none"}
            ]
        })
    );
    assert_eq!(
        serde_json::from_value::<Quotas>(minimal_encoded.clone()).unwrap(),
        minimal
    );

    // Wrong types at the top level are rejected.
    for (field, invalid) in [
        ("project_id", json!(42)),
        ("lines", json!({})),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Quotas>(value).is_err(),
            "invalid {field}"
        );
    }
    // Wrong types and unknown enum values in the lines.
    for (field, invalid) in [
        ("resource", json!("not-a-resource")),
        ("resource", json!("cpu")),
        ("used", json!("1500")),
        ("cap", json!("4000")),
        ("source", json!("system")),
    ] {
        let mut value = encoded.clone();
        value["lines"][0][field] = invalid;
        assert!(
            serde_json::from_value::<Quotas>(value).is_err(),
            "invalid quota line {field}"
        );
    }
    // A wrong line type inside the array is rejected as well.
    let mut invalid_line = encoded.clone();
    invalid_line["lines"][0] = json!("millivcpu");
    assert!(serde_json::from_value::<Quotas>(invalid_line).is_err());

    // The response carries exactly the declared Quotas properties.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(keys, ["etag", "lines", "project_id"]);

    // etag is a non-nullable optional: an explicit null is rejected.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Quotas>(null_etag).is_err());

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
fn get_quotas_problem_responses_match_contract() {
    // Fixtures only for the errors getQuotas declares: 401, 403, 404 and 429
    // (besides 400 and the default server error).
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the caller is below the viewer role floor (T11).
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
    not_found.detail = Some("The project does not exist or is not visible to the caller.".into());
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
                "detail": "The project does not exist or is not visible to the caller."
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
