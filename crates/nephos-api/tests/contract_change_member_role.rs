//! Verify changeMemberRole request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// PATCH /projects/{project}/members/{account} changes one member's project
// role. The operation requires the owner role (x-min-role: owner), is a
// write (x-write: true) and carries the project and account ids as required
// UUID path parameters (components/parameters/ProjectId and AccountId) plus
// an optional If-Match header (components/parameters/IfMatch) for optimistic
// concurrency. The requestBody is required and sent as
// application/merge-patch+json with the MemberUpdate schema. Demoting the
// last owner would fail with 422 FAILED_PRECONDITION.
struct ChangeMemberRoleRequest {
    method: Method,
    path: String,
    headers: ChangeMemberRoleHeaders,
    body: MemberUpdate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ChangeMemberRoleHeaders {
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

// The account path parameter is a string in uuid format
// (components/parameters/AccountId), so the mirror rejects any other text.
#[derive(Debug, PartialEq)]
struct AccountId(String);

impl Serialize for AccountId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for AccountId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        if !is_uuid(&value) {
            return Err(D::Error::custom("account must be a UUID string"));
        }
        Ok(Self(value))
    }
}

// The typed mirror of the path template:
// {"project": <uuid>, "account": <uuid>}.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct ChangeMemberRolePath {
    project: ProjectId,
    account: AccountId,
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

// The project role accepts only the values declared by the contract (D-77).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
}

// MemberUpdate is the merge-patch body of changeMemberRole: role is the only
// property and it is required and non-nullable, so the patch always names
// exactly one new role.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct MemberUpdate {
    role: Role,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// The account kind accepts only the values declared by the contract.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// AccountSummary carries the fields any signed-in user may see about another
// account (member picker O11). id, kind, username and display_name are all
// required and non-nullable; the schema carries no credential material.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AccountSummary {
    id: String,
    kind: AccountKind,
    username: String,
    display_name: String,
}

// Member: account, role and added_at are required. added_by is a nullable
// Ref and last_active_at a nullable string; etag is a readOnly optional
// non-nullable string. The 200 response also carries an ETag header, which
// is not part of the Member schema.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Member {
    account: AccountSummary,
    role: Role,
    #[serde(skip_serializing_if = "Option::is_none")]
    added_by: Option<Ref>,
    added_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_active_at: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
}

// The contract's synthetic examples for the path parameters.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const ACCOUNT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

#[test]
fn change_member_role_request_matches_contract() {
    let path_params = ChangeMemberRolePath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
        account: AccountId(ACCOUNT_EXAMPLE.into()),
    };
    let request = ChangeMemberRoleRequest {
        method: Method::PATCH,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/members/{ACCOUNT_EXAMPLE}"),
        headers: ChangeMemberRoleHeaders {
            if_match: Some("\"member-0193e0a4\"".into()),
        },
        body: MemberUpdate { role: Role::Viewer },
    };
    assert_eq!(request.method, Method::PATCH);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/members/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09"
    );
    // The rendered path carries both typed parameters under the /api/v1 prefix.
    assert!(
        request
            .path
            .starts_with(&format!("/api/v1/projects/{}", path_params.project.0))
    );
    assert!(
        request
            .path
            .contains(&format!("/members/{}", path_params.account.0))
    );

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(headers, json!({"If-Match": "\"member-0193e0a4\""}));
    assert_eq!(
        serde_json::from_value::<ChangeMemberRoleHeaders>(headers).unwrap(),
        request.headers
    );
    // If-Match is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(ChangeMemberRoleHeaders { if_match: None }).unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<ChangeMemberRoleHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<ChangeMemberRoleHeaders>(json!({"If-Match": null})).is_err());
    assert!(serde_json::from_value::<ChangeMemberRoleHeaders>(json!({"If-Match": 42})).is_err());

    let body = serde_json::to_value(&request.body).unwrap();
    assert_eq!(body, json!({"role": "viewer"}));
    assert_eq!(
        serde_json::from_value::<MemberUpdate>(body.clone()).unwrap(),
        request.body
    );
    // role is the only property and it is required: an empty patch, a null
    // body, a missing role, a null role and every value outside the declared
    // enum are rejected.
    assert!(serde_json::from_value::<MemberUpdate>(json!({})).is_err());
    assert!(serde_json::from_value::<MemberUpdate>(json!(null)).is_err());
    for invalid in [json!(42), json!(false), json!("admin"), json!(null)] {
        assert!(
            serde_json::from_value::<MemberUpdate>(json!({"role": invalid})).is_err(),
            "invalid role {invalid}"
        );
    }
    // Every declared role value round-trips.
    for expected in ["owner", "member", "viewer"] {
        let encoded = json!({"role": expected});
        let decoded = serde_json::from_value::<MemberUpdate>(encoded.clone()).unwrap();
        assert_eq!(serde_json::to_value(&decoded).unwrap(), encoded);
    }
}

#[test]
fn change_member_role_path_parameters_match_contract() {
    let path_params = ChangeMemberRolePath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
        account: AccountId(ACCOUNT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(
        encoded,
        json!({"project": PROJECT_EXAMPLE, "account": ACCOUNT_EXAMPLE})
    );
    assert_eq!(
        serde_json::from_value::<ChangeMemberRolePath>(encoded.clone()).unwrap(),
        path_params
    );
    // project and account are both required path parameters.
    for field in ["project", "account"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<ChangeMemberRolePath>(missing).is_err(),
            "missing {field}"
        );
    }
    // Only a UUID string is a valid id; wrong types and malformed ids fail.
    for invalid in [
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("0193e0a47c1e7b2a9f613c2d8e4a1b07"),
        json!("ggggg0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
        json!(42),
        json!(false),
        json!(null),
    ] {
        for field in ["project", "account"] {
            let mut value = encoded.clone();
            value[field] = invalid.clone();
            assert!(
                serde_json::from_value::<ChangeMemberRolePath>(value).is_err(),
                "invalid {field} {invalid}"
            );
        }
    }
    assert!(serde_json::from_value::<ChangeMemberRolePath>(json!(null)).is_err());
}

#[test]
fn change_member_role_success_response_matches_contract() {
    // The 200 response carries the updated Member and a fresh ETag header
    // (a strong ETag quoted string), which the next write sends back as
    // If-Match.
    let fixture = Member {
        account: AccountSummary {
            id: ACCOUNT_EXAMPLE.into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-MEMBER".into(),
            display_name: "Synthetic Member".into(),
        },
        // The caller demoted the member from member to viewer.
        role: Role::Viewer,
        added_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "synthetic-owner".into(),
        }),
        added_at: "2026-12-19T08:22:00Z".into(),
        last_active_at: None,
        etag: Some("\"member-0193e0a4-v2\"".into()),
    };
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({
            "account": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "kind": "local",
                "username": "SYNTHETIC-MEMBER",
                "display_name": "Synthetic Member"
            },
            "role": "viewer",
            "added_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "synthetic-owner"},
            "added_at": "2026-12-19T08:22:00Z",
            "etag": "\"member-0193e0a4-v2\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Member>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::OK.as_u16(), 200);

    // Required fields: account, role and added_at.
    for field in ["account", "role", "added_at"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Member>(missing).is_err(),
            "missing {field}"
        );
    }
    // account is an AccountSummary with required id, kind, username and
    // display_name.
    for field in ["id", "kind", "username", "display_name"] {
        let mut missing = encoded.clone();
        missing["account"].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Member>(missing).is_err(),
            "missing account.{field}"
        );
    }
    for (field, invalid) in [
        ("account", json!(42)),
        ("role", json!("admin")),
        ("role", json!(42)),
        ("added_by", json!(42)),
        ("added_at", json!(42)),
        ("last_active_at", json!(42)),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<Member>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!("admin")),
        ("username", json!(42)),
        ("display_name", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["account"][field] = invalid;
        assert!(
            serde_json::from_value::<Member>(value).is_err(),
            "invalid account.{field}"
        );
    }
    // added_by and last_active_at are nullable; the fixture also
    // deserializes with an explicit null for each of them.
    assert!(
        serde_json::from_value::<Member>(json!({
            "account": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "kind": "local",
                "username": "SYNTHETIC-MEMBER",
                "display_name": "Synthetic Member"
            },
            "role": "viewer",
            "added_at": "2026-12-19T08:22:00Z",
            "added_by": null,
            "last_active_at": null
        }))
        .is_ok()
    );
    // etag is a non-nullable optional: an explicit null is rejected.
    let mut null_etag = encoded.clone();
    null_etag["etag"] = json!(null);
    assert!(serde_json::from_value::<Member>(null_etag).is_err());

    // Only the required fields are enough; optional properties may be omitted.
    let minimal = Member {
        account: AccountSummary {
            id: ACCOUNT_EXAMPLE.into(),
            kind: AccountKind::Sso,
            username: "SYNTHETIC-SSO-MEMBER".into(),
            display_name: "Synthetic SSO Member".into(),
        },
        role: Role::Owner,
        added_by: None,
        added_at: "2026-12-19T08:22:00Z".into(),
        last_active_at: None,
        etag: None,
    };
    let minimal_encoded = serde_json::to_value(&minimal).unwrap();
    assert_eq!(
        minimal_encoded,
        json!({
            "account": {
                "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
                "kind": "sso",
                "username": "SYNTHETIC-SSO-MEMBER",
                "display_name": "Synthetic SSO Member"
            },
            "role": "owner",
            "added_at": "2026-12-19T08:22:00Z"
        })
    );
    assert_eq!(
        serde_json::from_value::<Member>(minimal_encoded).unwrap(),
        minimal
    );

    // The response carries member data only: the fixture emits exactly the
    // declared properties and no serialized value contains credential
    // material.
    let mut keys: Vec<&str> = encoded
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    // last_active_at is None in the fixture, so it is omitted; the nullable
    // properties that appear carry only declared member data.
    assert_eq!(keys, ["account", "added_at", "added_by", "etag", "role"]);
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret", "token"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }
}

#[test]
fn change_member_role_problem_responses_match_contract() {
    // The operation declares 400, 401, 403, 404, 409, 412, 422, 429, 503 and
    // a default ServerError; the fixtures below cover the declared Problem
    // responses 401, 403, 404, 409 and 429 only.
    // 401: no valid session cookie or bearer token.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: the caller lacks the owner role (x-min-role: owner, T11).
    let mut forbidden = Problem::new(
        "https://nephos.dev/problems/permission-denied",
        "Permission Denied",
        StatusCode::FORBIDDEN,
        ErrorCode::PermissionDenied,
    );
    forbidden.detail =
        Some("Changing a member's role requires the owner role on the project.".into());
    // 404: the project or the member is unknown or not visible to the caller,
    // so ids don't leak (T12).
    let mut not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    not_found.detail = Some("No such project or member, or the caller may not see them.".into());
    // 409: CONFLICT, e.g. the membership changed while the request was in
    // flight.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::Conflict,
    );
    conflict.detail = Some(
        "The membership changed while the request was in flight; re-read the member and retry."
            .into(),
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
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED", "detail": "Changing a member's role requires the owner role on the project."}),
        ),
        (
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND", "detail": "No such project or member, or the caller may not see them."}),
        ),
        (
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "CONFLICT", "detail": "The membership changed while the request was in flight; re-read the member and retry."}),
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
