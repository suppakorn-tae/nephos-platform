//! Verify updateSettings request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// PATCH /admin/settings ("Change Nephos cluster settings") carries no path or
// query parameters and one optional If-Match header
// (components/parameters/IfMatch) for optimistic concurrency: a stale ETag
// fails the write with 412. The requestBody is required and sent as
// application/merge-patch+json with the Settings schema. The role floor is
// admin (x-min-role) and the operation is a write (x-write: true); it pushes
// CPU weights and pool thresholds to every node via NodeConfig.
struct UpdateSettingsRequest {
    method: Method,
    path: String,
    headers: UpdateSettingsHeaders,
    body: SettingsPatch,
}

// The If-Match header is optional in the contract: omitting it is fine, while
// an explicit null or a non-string value is rejected.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct UpdateSettingsHeaders {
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

// Settings is a JSON Merge Patch, so every property is optional. The contract
// declares each section as a non-nullable object, so the mirror rejects an
// explicit null there; only fields declared as [type, 'null'] accept one
// (RFC 7396 reset).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SettingsPatch {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    placement: Option<Placement>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    pools: Option<Pools>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    metrics: Option<Metrics>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    projects: Option<Projects>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    recipes: Option<Recipes>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    backups: Option<Backups>,
}

// The 200 response carries the full Settings representation plus the readOnly
// etag, which the next write sends back as If-Match. The etag is not part of
// the request patch.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Settings {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    placement: Option<Placement>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    pools: Option<Pools>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    metrics: Option<Metrics>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    projects: Option<Projects>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    recipes: Option<Recipes>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    backups: Option<Backups>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// Placement holds the node defaults and the cgroup CPU weights. Every number
// is non-nullable, so an explicit null is rejected; the mirror checks the
// types while the contract minimum/maximum bounds stay documentation.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Placement {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    cpu_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    disk_overcommit: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    host_reserve_millivcpu: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    control_plane_cpu_weight: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    system_cpu_weight: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    workload_cpu_weight: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    host_reserve_base_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    host_reserve_per_vm_mib: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    live_growth_factor: Option<f64>,
}

// Pool admission thresholds in percent.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Pools {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    warn_pct: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    block_pct: Option<i64>,
}

// Metrics retention windows in days.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Metrics {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    full_days: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    hourly_days: Option<i64>,
}

// Project admission policy. default_max_projects is contract-nullable
// ([integer, 'null']): an explicit null clears the cap; allow_project_creation
// is non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Projects {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    allow_project_creation: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    default_max_projects: Option<i64>,
}

// Recipe version offers (Tae, 19 Dec).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Recipes {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    versions_offered: Option<i64>,
}

// Backup destinations. folder and cron are contract-nullable strings; enabled
// is non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DbCopy {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cron: Option<String>,
}

// Backups section: folder is contract-nullable, bandwidth_bps is
// non-nullable, and db_copy is a non-nullable object.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Backups {
    #[serde(skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    bandwidth_bps: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    db_copy: Option<DbCopy>,
}

#[test]
fn update_settings_request_matches_contract() {
    let request = UpdateSettingsRequest {
        method: Method::PATCH,
        path: "/api/v1/admin/settings".into(),
        headers: UpdateSettingsHeaders {
            if_match: Some("\"settings-v1\"".into()),
        },
        // A merge patch may touch only some sections and some fields.
        body: SettingsPatch {
            placement: Some(Placement {
                cpu_overcommit: Some(2.5),
                disk_overcommit: None,
                host_reserve_millivcpu: Some(250),
                control_plane_cpu_weight: None,
                system_cpu_weight: None,
                workload_cpu_weight: None,
                host_reserve_base_mib: None,
                host_reserve_per_vm_mib: None,
                live_growth_factor: None,
            }),
            pools: Some(Pools {
                warn_pct: Some(75),
                block_pct: Some(90),
            }),
            metrics: None,
            projects: Some(Projects {
                allow_project_creation: Some(false),
                default_max_projects: None,
            }),
            recipes: None,
            backups: None,
        },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(request.path, "/api/v1/admin/settings");

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"settings-v1\""}));
    assert_eq!(
        serde_json::from_value::<UpdateSettingsHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(UpdateSettingsHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<UpdateSettingsHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<UpdateSettingsHeaders>(json!({"If-Match": null})).is_err());
    assert!(serde_json::from_value::<UpdateSettingsHeaders>(json!({"If-Match": 42})).is_err());

    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        body,
        json!({
            "placement": {"cpu_overcommit": 2.5, "host_reserve_millivcpu": 250},
            "pools": {"warn_pct": 75, "block_pct": 90},
            "projects": {"allow_project_creation": false}
        })
    );
    assert_eq!(
        serde_json::from_value::<SettingsPatch>(body.clone()).unwrap(),
        request.body
    );
    // Settings has no required properties: an empty merge patch is valid, and
    // the body itself must be an object.
    assert!(serde_json::from_value::<SettingsPatch>(json!({})).is_ok());
    for invalid in [json!(null), json!(42), json!("patch")] {
        assert!(
            serde_json::from_value::<SettingsPatch>(invalid.clone()).is_err(),
            "invalid body {invalid}"
        );
    }
    // Sections are non-nullable objects: an explicit null or a wrong type is
    // rejected.
    for (section, invalid) in [
        ("placement", json!(null)),
        ("placement", json!(42)),
        ("pools", json!("x")),
        ("metrics", json!(null)),
        ("projects", json!("nope")),
        ("recipes", json!(42)),
        ("backups", json!(false)),
    ] {
        assert!(
            serde_json::from_value::<SettingsPatch>(json!({section: invalid.clone()})).is_err(),
            "invalid {section} {invalid}"
        );
    }
    // Non-nullable leaves reject an explicit null and wrong types; the mirror
    // checks types, not the contract numeric bounds.
    for (section, field, invalid) in [
        ("placement", "cpu_overcommit", json!(null)),
        ("placement", "cpu_overcommit", json!("2.5")),
        ("placement", "host_reserve_millivcpu", json!(1.5)),
        ("placement", "live_growth_factor", json!(false)),
        ("pools", "warn_pct", json!(null)),
        ("pools", "block_pct", json!("90")),
        ("metrics", "full_days", json!(7.5)),
        ("projects", "allow_project_creation", json!(null)),
        ("projects", "allow_project_creation", json!("false")),
        ("recipes", "versions_offered", json!(null)),
        ("backups", "bandwidth_bps", json!(null)),
        ("backups", "db_copy", json!(null)),
        ("backups", "db_copy", json!(42)),
    ] {
        assert!(
            serde_json::from_value::<SettingsPatch>(json!({section: {field: invalid.clone()}}))
                .is_err(),
            "invalid {section}.{field} {invalid}"
        );
    }
    // Contract-nullable fields accept an explicit null and decode to None.
    let nullable = serde_json::from_value::<SettingsPatch>(json!({
        "projects": {"default_max_projects": null},
        "backups": {"folder": null, "db_copy": {"folder": null, "cron": null}}
    }))
    .unwrap();
    assert_eq!(
        nullable.projects,
        Some(Projects {
            allow_project_creation: None,
            default_max_projects: None,
        })
    );
    let backups = nullable.backups.unwrap();
    assert_eq!(backups.folder, None);
    let db_copy = backups.db_copy.unwrap();
    assert_eq!(db_copy.folder, None);
    assert_eq!(db_copy.cron, None);
}

#[test]
fn update_settings_success_response_matches_contract() {
    // The 200 response carries the full Settings representation and a fresh
    // ETag header (a strong ETag quoted string), which the next write sends
    // back as If-Match. The header itself is not part of the schema.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    let fixture = Settings {
        placement: Some(Placement {
            cpu_overcommit: Some(2.5),
            disk_overcommit: Some(3.0),
            host_reserve_millivcpu: Some(250),
            control_plane_cpu_weight: Some(400),
            system_cpu_weight: Some(200),
            workload_cpu_weight: Some(100),
            host_reserve_base_mib: Some(2048),
            host_reserve_per_vm_mib: Some(64),
            live_growth_factor: Some(1.5),
        }),
        pools: Some(Pools {
            warn_pct: Some(75),
            block_pct: Some(90),
        }),
        metrics: Some(Metrics {
            full_days: Some(14),
            hourly_days: Some(180),
        }),
        projects: Some(Projects {
            allow_project_creation: Some(false),
            default_max_projects: Some(10),
        }),
        recipes: Some(Recipes {
            versions_offered: Some(5),
        }),
        backups: Some(Backups {
            folder: Some("/srv/nephos-backups-synthetic".into()),
            bandwidth_bps: Some(500_000_000),
            db_copy: Some(DbCopy {
                enabled: Some(true),
                folder: Some("/srv/nephos-db-copies-synthetic".into()),
                cron: Some("30 2 * * *".into()),
            }),
        }),
        etag: Some("\"settings-v2\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "placement": {
                "cpu_overcommit": 2.5,
                "disk_overcommit": 3.0,
                "host_reserve_millivcpu": 250,
                "control_plane_cpu_weight": 400,
                "system_cpu_weight": 200,
                "workload_cpu_weight": 100,
                "host_reserve_base_mib": 2048,
                "host_reserve_per_vm_mib": 64,
                "live_growth_factor": 1.5
            },
            "pools": {"warn_pct": 75, "block_pct": 90},
            "metrics": {"full_days": 14, "hourly_days": 180},
            "projects": {"allow_project_creation": false, "default_max_projects": 10},
            "recipes": {"versions_offered": 5},
            "backups": {
                "folder": "/srv/nephos-backups-synthetic",
                "bandwidth_bps": 500000000,
                "db_copy": {
                    "enabled": true,
                    "folder": "/srv/nephos-db-copies-synthetic",
                    "cron": "30 2 * * *"
                }
            },
            "etag": "\"settings-v2\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Settings>(encoded.clone()).unwrap(),
        fixture
    );

    // Settings declares no required properties, so the empty object is a
    // valid (all-defaults) representation.
    let empty = Settings {
        placement: None,
        pools: None,
        metrics: None,
        projects: None,
        recipes: None,
        backups: None,
        etag: None,
    };
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    assert_eq!(
        serde_json::from_value::<Settings>(json!({})).unwrap(),
        empty
    );
    // etag is a readOnly non-nullable optional: an explicit null is rejected.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Settings>(null_etag).is_err());
    // Contract-nullable fields accept null and decode to None.
    let mut nullable = encoded.clone();
    nullable["projects"]["default_max_projects"] = json!(null);
    nullable["backups"]["folder"] = json!(null);
    nullable["backups"]["db_copy"]["folder"] = json!(null);
    nullable["backups"]["db_copy"]["cron"] = json!(null);
    let decoded = serde_json::from_value::<Settings>(nullable).unwrap();
    assert_eq!(decoded.projects.unwrap().default_max_projects, None);
    let backups = decoded.backups.unwrap();
    assert_eq!(backups.folder, None);
    let db_copy = backups.db_copy.unwrap();
    assert_eq!(db_copy.folder, None);
    assert_eq!(db_copy.cron, None);
    // Wrong section types are rejected.
    for (section, invalid) in [
        ("placement", json!(42)),
        ("pools", json!("x")),
        ("metrics", json!(true)),
        ("projects", json!(null)),
        ("recipes", json!(42)),
        ("backups", json!(false)),
        ("etag", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[section] = invalid.clone();
        assert!(
            serde_json::from_value::<Settings>(value).is_err(),
            "invalid {section} {invalid}"
        );
    }
    // Wrong leaf types are rejected at every nesting level.
    for (section, field, invalid) in [
        ("placement", "cpu_overcommit", json!("2.5")),
        ("placement", "disk_overcommit", json!(null)),
        ("placement", "host_reserve_millivcpu", json!(1.5)),
        ("pools", "warn_pct", json!(75.5)),
        ("pools", "block_pct", json!(false)),
        ("metrics", "full_days", json!(null)),
        ("metrics", "hourly_days", json!("180")),
        ("projects", "allow_project_creation", json!("false")),
        ("projects", "default_max_projects", json!("10")),
        ("recipes", "versions_offered", json!(1.5)),
        ("backups", "folder", json!(42)),
        ("backups", "bandwidth_bps", json!(null)),
        ("backups", "db_copy", json!(null)),
        ("backups", "db_copy", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[section][field] = invalid.clone();
        assert!(
            serde_json::from_value::<Settings>(value).is_err(),
            "invalid {section}.{field} {invalid}"
        );
    }
    // The db_copy leaves are rejected the same way.
    for (field, invalid) in [
        ("enabled", json!(null)),
        ("folder", json!(false)),
        ("cron", json!(42)),
    ] {
        let mut value = encoded.clone();
        value["backups"]["db_copy"][field] = invalid.clone();
        assert!(
            serde_json::from_value::<Settings>(value).is_err(),
            "invalid backups.db_copy.{field} {invalid}"
        );
    }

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
            "backups",
            "etag",
            "metrics",
            "placement",
            "pools",
            "projects",
            "recipes"
        ]
    );
}

#[test]
fn update_settings_problem_responses_match_contract() {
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
    // 409: a concurrent settings write is in flight, so the node push cannot
    // start; the Conflict response also allows the other declared codes.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some("Another settings change is already being applied.".into());
    // 422: the request is well formed but breaks a rule; FAILED_PRECONDITION
    // is one of the codes declared for the Unprocessable response.
    let mut unprocessable = Problem::new(
        "https://nephos.dev/problems/failed-precondition",
        "Failed Precondition",
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::FailedPrecondition,
    );
    unprocessable.detail = Some("Pool block_pct must be greater than warn_pct.".into());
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
                "detail": "Another settings change is already being applied."
            }),
        ),
        (
            unprocessable,
            json!({
                "type": "https://nephos.dev/problems/failed-precondition",
                "title": "Failed Precondition",
                "status": 422,
                "code": "FAILED_PRECONDITION",
                "detail": "Pool block_pct must be greater than warn_pct."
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
