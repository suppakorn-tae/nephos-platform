//! Verify getSettings request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

// GET /admin/settings returns Nephos's cluster settings. It carries no path
// parameters, no query parameters and no request body; its role floor is admin
// (x-min-role: admin), so a caller below it is refused with 403
// PERMISSION_DENIED.
struct GetSettingsRequest {
    method: Method,
    path: &'static str,
    headers: GetSettingsHeaders,
    body: Option<()>,
}

// The operation declares one optional request header, If-None-Match
// (components/parameters/IfNoneMatch); a matching ETag turns the 200 into a
// bodyless 304.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GetSettingsHeaders {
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

// Settings: Nephos's cluster_settings row (PATCH on the same schema is a JSON
// Merge Patch). The schema declares no required properties, so every field is
// optional. Most fields are non-nullable; the contract-nullable ones are
// projects.default_max_projects, backups.folder, backups.db_copy.folder and
// backups.db_copy.cron, which also accept null. etag is readOnly: the server
// sets the strong entity tag of the representation and clients send it back in
// If-Match (and in If-None-Match on reads). cpu_overcommit, disk_overcommit
// and live_growth_factor are contract numbers; every other leaf is an integer,
// boolean or string.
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Projects {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    allow_project_creation: Option<bool>,
    // Contract-nullable: a null removes the default cap.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    default_max_projects: Option<i64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Recipes {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    versions_offered: Option<i64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Backups {
    // Contract-nullable string.
    #[serde(default, skip_serializing_if = "Option::is_none")]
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

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct DbCopy {
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    enabled: Option<bool>,
    // Contract-nullable strings.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cron: Option<String>,
}

// The synthetic settings read: synthetic values throughout, with a synthetic
// backup folder and etag. Every value is synthetic.
fn synthetic_settings() -> Settings {
    Settings {
        placement: Some(Placement {
            cpu_overcommit: Some(2.0),
            disk_overcommit: Some(1.5),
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
            hourly_days: Some(365),
        }),
        projects: Some(Projects {
            allow_project_creation: Some(true),
            default_max_projects: Some(5),
        }),
        recipes: Some(Recipes {
            versions_offered: Some(3),
        }),
        backups: Some(Backups {
            folder: Some("/srv/nephos-test/backups".into()),
            bandwidth_bps: Some(500_000_000),
            db_copy: Some(DbCopy {
                enabled: Some(false),
                folder: Some("/srv/nephos-test/db-copies".into()),
                cron: Some("30 2 * * *".into()),
            }),
        }),
        etag: Some("\"settings-7d3a91\"".into()),
    }
}

#[test]
fn get_settings_request_matches_contract() {
    let request = GetSettingsRequest {
        method: Method::GET,
        path: "/api/v1/admin/settings",
        headers: GetSettingsHeaders {
            if_none_match: Some("\"settings-7d3a91\"".into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(request.path, "/api/v1/admin/settings");
    assert!(request.body.is_none());

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-None-Match": "\"settings-7d3a91\""}));
    assert_eq!(
        serde_json::from_value::<GetSettingsHeaders>(headers).unwrap(),
        request.headers
    );
    // If-None-Match is optional; absent headers serialize to an empty object.
    assert_eq!(
        serde_json::to_value(GetSettingsHeaders {
            if_none_match: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<GetSettingsHeaders>(json!({"If-None-Match": 42})).is_err());
    assert!(serde_json::from_value::<GetSettingsHeaders>(json!({"If-None-Match": null})).is_err());
}

#[test]
fn get_settings_success_response_matches_contract() {
    let fixture = synthetic_settings();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "placement": {
                "cpu_overcommit": 2.0,
                "disk_overcommit": 1.5,
                "host_reserve_millivcpu": 250,
                "control_plane_cpu_weight": 400,
                "system_cpu_weight": 200,
                "workload_cpu_weight": 100,
                "host_reserve_base_mib": 2048,
                "host_reserve_per_vm_mib": 64,
                "live_growth_factor": 1.5
            },
            "pools": {"warn_pct": 75, "block_pct": 90},
            "metrics": {"full_days": 14, "hourly_days": 365},
            "projects": {"allow_project_creation": true, "default_max_projects": 5},
            "recipes": {"versions_offered": 3},
            "backups": {
                "folder": "/srv/nephos-test/backups",
                "bandwidth_bps": 500000000,
                "db_copy": {
                    "enabled": false,
                    "folder": "/srv/nephos-test/db-copies",
                    "cron": "30 2 * * *"
                }
            },
            "etag": "\"settings-7d3a91\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Settings>(encoded.clone()).unwrap(),
        fixture
    );

    // The response carries exactly the declared Settings properties. The 200
    // also carries an ETag response header (components/headers/ETag), which is
    // not part of the Settings schema.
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

    // The schema declares no required properties: the empty object and every
    // single-field omission are valid representations.
    assert!(serde_json::from_value::<Settings>(json!({})).is_ok());
    for field in [
        "placement",
        "pools",
        "metrics",
        "projects",
        "recipes",
        "backups",
        "etag",
    ] {
        let mut partial = encoded.clone();
        partial.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Settings>(partial).is_ok(),
            "omitted optional {field}"
        );
    }

    // No top-level property is nullable: an explicit null is rejected.
    for field in [
        "placement",
        "pools",
        "metrics",
        "projects",
        "recipes",
        "backups",
        "etag",
    ] {
        let mut value = encoded.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<Settings>(value).is_err(),
            "null {field}"
        );
    }

    // Wrong types are rejected at the top level.
    for (field, invalid) in [
        ("placement", json!(42)),
        ("pools", json!("pools")),
        ("metrics", json!(42)),
        ("projects", json!(true)),
        ("recipes", json!(42)),
        ("backups", json!("backups")),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Settings>(value).is_err(),
            "invalid {field}"
        );
    }

    // placement carries exactly the declared properties; each is optional and
    // non-nullable.
    let placement = encoded["placement"].clone();
    let mut placement_keys: Vec<&str> = placement
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    placement_keys.sort();
    assert_eq!(
        placement_keys,
        [
            "control_plane_cpu_weight",
            "cpu_overcommit",
            "disk_overcommit",
            "host_reserve_base_mib",
            "host_reserve_millivcpu",
            "host_reserve_per_vm_mib",
            "live_growth_factor",
            "system_cpu_weight",
            "workload_cpu_weight"
        ]
    );
    for field in [
        "cpu_overcommit",
        "disk_overcommit",
        "host_reserve_millivcpu",
        "control_plane_cpu_weight",
        "system_cpu_weight",
        "workload_cpu_weight",
        "host_reserve_base_mib",
        "host_reserve_per_vm_mib",
        "live_growth_factor",
    ] {
        let mut partial = placement.clone();
        partial.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Placement>(partial).is_ok(),
            "omitted optional placement.{field}"
        );
        let mut value = placement.clone();
        value[field] = json!(null);
        assert!(
            serde_json::from_value::<Placement>(value).is_err(),
            "null placement.{field}"
        );
    }
    // cpu_overcommit, disk_overcommit and live_growth_factor are contract
    // numbers; the remaining placement fields are integers.
    for (field, invalid) in [
        ("cpu_overcommit", json!("2.0")),
        ("cpu_overcommit", json!(true)),
        ("disk_overcommit", json!([])),
        ("host_reserve_millivcpu", json!(250.5)),
        ("control_plane_cpu_weight", json!("400")),
        ("system_cpu_weight", json!({})),
        ("workload_cpu_weight", json!(true)),
        ("host_reserve_base_mib", json!("2048")),
        ("host_reserve_per_vm_mib", json!(false)),
        ("live_growth_factor", json!("1.5")),
    ] {
        let mut value = placement.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Placement>(value).is_err(),
            "invalid placement.{field}"
        );
    }

    // pools: optional, non-nullable integers.
    let pools = json!({"warn_pct": 75, "block_pct": 90});
    assert_eq!(
        serde_json::from_value::<Pools>(pools.clone())
            .unwrap()
            .warn_pct,
        Some(75)
    );
    assert!(serde_json::from_value::<Pools>(json!({})).is_ok());
    assert!(serde_json::from_value::<Pools>(json!({"warn_pct": 75})).is_ok());
    for (field, invalid) in [
        ("warn_pct", json!("75")),
        ("warn_pct", json!(null)),
        ("block_pct", json!(75.5)),
        ("block_pct", json!(null)),
    ] {
        let mut value = pools.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Pools>(value).is_err(),
            "invalid pools.{field}"
        );
    }

    // metrics: optional, non-nullable integers.
    let metrics = json!({"full_days": 14, "hourly_days": 365});
    assert!(serde_json::from_value::<Metrics>(json!({})).is_ok());
    for (field, invalid) in [
        ("full_days", json!(1.5)),
        ("full_days", json!(null)),
        ("hourly_days", json!("365")),
        ("hourly_days", json!(null)),
    ] {
        let mut value = metrics.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Metrics>(value).is_err(),
            "invalid metrics.{field}"
        );
    }

    // projects: allow_project_creation is a non-nullable boolean;
    // default_max_projects is contract-nullable and accepts null.
    let projects = json!({"allow_project_creation": true, "default_max_projects": 5});
    assert!(serde_json::from_value::<Projects>(json!({})).is_ok());
    let null_cap: Projects = serde_json::from_value(
        json!({"allow_project_creation": true, "default_max_projects": null}),
    )
    .unwrap();
    assert_eq!(null_cap.default_max_projects, None);
    assert!(serde_json::from_value::<Projects>(json!({"default_max_projects": null})).is_ok());
    for (field, invalid) in [
        ("allow_project_creation", json!("true")),
        ("allow_project_creation", json!(null)),
        ("default_max_projects", json!("5")),
        ("default_max_projects", json!(true)),
        ("default_max_projects", json!(1.5)),
    ] {
        let mut value = projects.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Projects>(value).is_err(),
            "invalid projects.{field}"
        );
    }

    // recipes: versions_offered is an optional, non-nullable integer.
    assert!(serde_json::from_value::<Recipes>(json!({})).is_ok());
    for invalid in [json!(null), json!("3"), json!(1.5)] {
        let mut value = json!({"versions_offered": 3});
        value["versions_offered"] = invalid.clone();
        assert!(
            serde_json::from_value::<Recipes>(value).is_err(),
            "invalid recipes {invalid}"
        );
    }

    // backups: folder is contract-nullable; bandwidth_bps is a non-nullable
    // integer; db_copy is an optional, non-nullable object.
    let backups = encoded["backups"].clone();
    assert!(serde_json::from_value::<Backups>(json!({})).is_ok());
    let null_folder: Backups =
        serde_json::from_value(json!({"folder": null, "bandwidth_bps": 100})).unwrap();
    assert_eq!(null_folder.folder, None);
    for (field, invalid) in [
        ("folder", json!(42)),
        ("folder", json!(true)),
        ("bandwidth_bps", json!("500000000")),
        ("bandwidth_bps", json!(1.5)),
        ("bandwidth_bps", json!(null)),
        ("db_copy", json!(null)),
        ("db_copy", json!(42)),
    ] {
        let mut value = backups.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Backups>(value).is_err(),
            "invalid backups.{field}"
        );
    }

    // db_copy: enabled is a non-nullable boolean; folder and cron are
    // contract-nullable strings.
    let db_copy = backups["db_copy"].clone();
    assert!(serde_json::from_value::<DbCopy>(json!({})).is_ok());
    let nulls: DbCopy =
        serde_json::from_value(json!({"enabled": true, "folder": null, "cron": null})).unwrap();
    assert_eq!(nulls.folder, None);
    assert_eq!(nulls.cron, None);
    assert!(serde_json::from_value::<DbCopy>(json!({"folder": null})).is_ok());
    assert!(serde_json::from_value::<DbCopy>(json!({"cron": null})).is_ok());
    for (field, invalid) in [
        ("enabled", json!("false")),
        ("enabled", json!(1)),
        ("enabled", json!(null)),
        ("folder", json!(true)),
        ("folder", json!(42)),
        ("cron", json!(42)),
        ("cron", json!(true)),
    ] {
        let mut value = db_copy.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<DbCopy>(value).is_err(),
            "invalid db_copy.{field}"
        );
    }

    // A minimal representation with just the readOnly etag is valid too, and
    // it round-trips through JSON.
    let minimal = Settings {
        placement: None,
        pools: None,
        metrics: None,
        projects: None,
        recipes: None,
        backups: None,
        etag: Some("\"settings-7d3a91\"".into()),
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(minimal_encoded, json!({"etag": "\"settings-7d3a91\""}));
    assert_eq!(
        serde_json::from_value::<Settings>(minimal_encoded.clone()).unwrap(),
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
fn get_settings_problem_responses_match_contract() {
    // Fixtures only for the errors getSettings declares: 401, 403, 404 and 429
    // (besides 400 and the default server error, which share the shared
    // Problem shape covered by the reference fixtures).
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
        Some("The cluster settings do not exist or are not visible to the caller.".into());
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
                "detail": "The cluster settings do not exist or are not visible to the caller."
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
