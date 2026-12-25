//! Verify addMember request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// POST /projects/{project}/members adds one account to a project. The
// operation requires the owner role (x-min-role: owner), declares the
// Idempotency-Key header without a required marker, and takes the project id
// as a required UUID path parameter.
struct AddMemberRequest {
    method: Method,
    path: String,
    headers: AddMemberHeaders,
    body: MemberCreate,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AddMemberHeaders {
    // The contract describes the value as a client-made unique key (UUID);
    // the fixture uses an obviously synthetic placeholder.
    #[serde(
        rename = "Idempotency-Key",
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    idempotency_key: Option<String>,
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
struct AddMemberPath {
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

// The contract's synthetic example for the project parameter.
const PROJECT_EXAMPLE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";

// The project role accepts only the values declared by the contract (D-77).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
}

// account_id (uuid format) and role are both required and non-nullable.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct MemberCreate {
    account_id: String,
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
// non-nullable string. The 201 response also carries Location and ETag
// headers, which are not part of the Member schema.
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

#[test]
fn add_member_request_matches_contract() {
    let path_params = AddMemberPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let request = AddMemberRequest {
        method: Method::POST,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/members"),
        headers: AddMemberHeaders {
            idempotency_key: Some("SYNTHETIC-IDEMPOTENCY-KEY".into()),
        },
        body: MemberCreate {
            account_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            role: Role::Member,
        },
    };
    assert_eq!(request.method, Method::POST);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/members"
    );
    // The rendered path carries the typed project parameter under /api/v1.
    assert!(
        request
            .path
            .starts_with(&format!("/api/v1/projects/{}", path_params.project.0))
    );
    assert!(request.path.ends_with("/members"));

    let headers = serde_json::to_value(&request.headers).unwrap();
    assert_eq!(
        headers,
        json!({"Idempotency-Key": "SYNTHETIC-IDEMPOTENCY-KEY"})
    );
    assert_eq!(
        serde_json::from_value::<AddMemberHeaders>(headers).unwrap(),
        request.headers
    );
    // The header is optional in the contract: omitting it is fine, while an
    // explicit null or a non-string value is rejected.
    assert_eq!(
        serde_json::to_value(AddMemberHeaders {
            idempotency_key: None
        })
        .unwrap(),
        json!({})
    );
    assert!(serde_json::from_value::<AddMemberHeaders>(json!({})).is_ok());
    assert!(serde_json::from_value::<AddMemberHeaders>(json!({"Idempotency-Key": null})).is_err());
    assert!(serde_json::from_value::<AddMemberHeaders>(json!({"Idempotency-Key": 42})).is_err());

    let encoded = serde_json::to_value(&request.body).unwrap();
    assert_eq!(
        encoded,
        json!({
            "account_id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09",
            "role": "member"
        })
    );
    assert_eq!(
        serde_json::from_value::<MemberCreate>(encoded.clone()).unwrap(),
        request.body
    );
    // account_id and role are both required.
    for field in ["account_id", "role"] {
        let mut missing = encoded.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<MemberCreate>(missing).is_err(),
            "missing {field}"
        );
    }
    for (field, invalid) in [
        ("account_id", json!(42)),
        ("account_id", json!(false)),
        ("account_id", json!(null)),
        ("role", json!(42)),
        ("role", json!("admin")),
        ("role", json!(null)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<MemberCreate>(value).is_err(),
            "invalid {field}"
        );
    }
    assert!(serde_json::from_value::<MemberCreate>(json!(null)).is_err());
}

#[test]
fn add_member_path_parameter_matches_contract() {
    let path_params = AddMemberPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<AddMemberPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<AddMemberPath>(missing).is_err());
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
            serde_json::from_value::<AddMemberPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<AddMemberPath>(json!(null)).is_err());
}

#[test]
fn add_member_success_matches_contract() {
    // The 201 response also declares Location and ETag headers.
    let fixture = Member {
        account: AccountSummary {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-MEMBER".into(),
            display_name: "Synthetic Member".into(),
        },
        // The added account joins as a member; the caller stays owner.
        role: Role::Member,
        added_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
            name: "synthetic-owner".into(),
        }),
        added_at: "2026-12-19T08:22:00Z".into(),
        last_active_at: None,
        etag: Some("\"member-0193e0a4\"".into()),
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
            "role": "member",
            "added_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", "name": "synthetic-owner"},
            "added_at": "2026-12-19T08:22:00Z",
            "etag": "\"member-0193e0a4\""
        })
    );
    assert_eq!(
        serde_json::from_value::<Member>(encoded.clone()).unwrap(),
        fixture
    );
    assert_eq!(StatusCode::CREATED.as_u16(), 201);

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
            "role": "member",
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
fn add_member_problem_responses_match_contract() {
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
    forbidden.detail = Some("Adding members requires the owner role on the project.".into());
    // 404: the project is unknown or hidden from the caller (T12).
    let mut not_found = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    not_found.detail = Some("No such project, or the caller may not see it.".into());
    // 409: the account is already a member, so ALREADY_EXISTS; the Conflict
    // response also allows CONFLICT.
    let mut conflict = Problem::new(
        "https://nephos.dev/problems/conflict",
        "Conflict",
        StatusCode::CONFLICT,
        ErrorCode::AlreadyExists,
    );
    conflict.detail = Some("This account is already a member of the project.".into());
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
            json!({"type": "https://nephos.dev/problems/permission-denied", "title": "Permission Denied", "status": 403, "code": "PERMISSION_DENIED", "detail": "Adding members requires the owner role on the project."}),
        ),
        (
            not_found,
            json!({"type": "https://nephos.dev/problems/not-found", "title": "Not Found", "status": 404, "code": "NOT_FOUND", "detail": "No such project, or the caller may not see it."}),
        ),
        (
            conflict,
            json!({"type": "https://nephos.dev/problems/conflict", "title": "Conflict", "status": 409, "code": "ALREADY_EXISTS", "detail": "This account is already a member of the project."}),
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
