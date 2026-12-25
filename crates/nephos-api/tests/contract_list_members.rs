//! Verify listMembers request and response fixtures against the API contract.

use axum::http::{Method, StatusCode};
use nephos_api::problem::{ErrorCode, Problem};
use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;

// GET /api/v1/projects/{project}/members carries the project id as a required
// UUID path parameter. The declared query parameters (page_size, page_token,
// order_by and role) carry no required marker, so the typed mirror keeps all
// four optional. The operation requires the viewer role (x-min-role: viewer)
// and is read-only (x-write: false).
struct ListMembersRequest {
    method: Method,
    path: String,
    query: ListMembersQuery,
    body: Option<()>,
}

// page_size defaults to 50 within the declared 1..=500 bounds; the fixture
// values stay inside those declared limits.
#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListMembersQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<Role>,
}

// The role filter accepts only the values declared by the contract (D-77).
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Member,
    Viewer,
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
struct ListMembersPath {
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

// order_by must match the declared pattern ^[a-z_]+( (asc|desc))?$: a
// lowercase field name with an optional direction suffix.
fn is_order_by(value: &str) -> bool {
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value, None),
    };
    let field_ok = !field.is_empty() && field.bytes().all(|b| b.is_ascii_lowercase() || b == b'_');
    let direction_ok = match direction {
        None => true,
        Some("asc") | Some("desc") => true,
        Some(_) => false,
    };
    field_ok && direction_ok
}

// AccountKind mirrors the account kind enum: local, sso or iam.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AccountKind {
    Local,
    Sso,
    Iam,
}

// AccountSummary: id, kind, username and display_name are all required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct AccountSummary {
    id: String,
    kind: AccountKind,
    username: String,
    display_name: String,
}

// Ref is a reference to another resource; id and name are required.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    id: String,
    name: String,
}

// Member: account, role and added_at are required. added_by is a nullable
// oneOf (Ref or null) and last_active_at is a nullable string; etag is a
// readOnly optional non-nullable string. The schema carries no credential
// material.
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

// MemberList is the Page schema plus the required items array.
// next_page_token is nullable and absent or null on the last page.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct MemberList {
    items: Vec<Member>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
    total_size: i64,
}

fn member_fixture() -> Member {
    Member {
        account: AccountSummary {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            kind: AccountKind::Local,
            username: "SYNTHETIC-OWNER".into(),
            display_name: "Synthetic Owner".into(),
        },
        role: Role::Owner,
        added_by: Some(Ref {
            id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09".into(),
            name: "synthetic-admin".into(),
        }),
        added_at: "2026-12-19T08:22:00Z".into(),
        last_active_at: Some("2026-12-20T09:30:00Z".into()),
        etag: Some("\"member-0193e0a4\"".into()),
    }
}

fn list_fixture() -> MemberList {
    MemberList {
        items: vec![
            member_fixture(),
            // A second member exercising the optional-field-absent case.
            Member {
                account: AccountSummary {
                    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08".into(),
                    kind: AccountKind::Sso,
                    username: "SYNTHETIC-VIEWER".into(),
                    display_name: "Synthetic Viewer".into(),
                },
                role: Role::Viewer,
                added_by: None,
                added_at: "2026-12-21T10:00:00Z".into(),
                last_active_at: None,
                etag: None,
            },
        ],
        next_page_token: Some("next-page".into()),
        total_size: 3,
    }
}

#[test]
fn list_members_request_matches_contract() {
    let request = ListMembersRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{PROJECT_EXAMPLE}/members"),
        query: ListMembersQuery {
            page_size: Some(2),
            page_token: Some("next-page".into()),
            order_by: Some("created_at desc".into()),
            role: Some(Role::Owner),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/members"
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size": 2, "page_token": "next-page", "order_by": "created_at desc", "role": "owner"})
    );
    assert_eq!(
        serde_json::from_value::<ListMembersQuery>(encoded.clone()).unwrap(),
        request.query
    );
    // Every declared query parameter is optional: an empty query and any
    // single-parameter subset are valid requests.
    assert_eq!(
        serde_json::from_value::<ListMembersQuery>(json!({})).unwrap(),
        ListMembersQuery::default()
    );
    assert_eq!(
        serde_json::from_value::<ListMembersQuery>(json!({"role": "viewer"})).unwrap(),
        ListMembersQuery {
            page_size: None,
            page_token: None,
            order_by: None,
            role: Some(Role::Viewer),
        }
    );
    // Fixture values stay inside the declared bounds: page_size 1..=500 and
    // order_by matching the declared "field direction" pattern.
    let page_size = request.query.page_size.unwrap();
    assert!(
        (1..=500).contains(&page_size),
        "page_size outside declared bounds"
    );
    assert!(is_order_by(request.query.order_by.as_ref().unwrap()));
    for (field, invalid) in [
        ("page_size", json!("25")),
        ("page_size", json!(1.5)),
        ("page_token", json!(1)),
        ("page_token", json!([])),
        ("order_by", json!(false)),
        ("order_by", json!(42)),
        ("role", json!(42)),
        ("role", json!("admin")),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<ListMembersQuery>(value).is_err(),
            "invalid {field}"
        );
    }
}

#[test]
fn list_members_path_parameter_matches_contract() {
    let path_params = ListMembersPath {
        project: ProjectId(PROJECT_EXAMPLE.into()),
    };
    let encoded = serde_json::to_value(&path_params).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT_EXAMPLE}));
    assert_eq!(
        serde_json::from_value::<ListMembersPath>(encoded.clone()).unwrap(),
        path_params
    );
    // project is a required path parameter.
    let mut missing = encoded.clone();
    missing.as_object_mut().unwrap().remove("project");
    assert!(serde_json::from_value::<ListMembersPath>(missing).is_err());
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
            serde_json::from_value::<ListMembersPath>(value).is_err(),
            "invalid project {invalid}"
        );
    }
    assert!(serde_json::from_value::<ListMembersPath>(json!(null)).is_err());
}

#[test]
fn list_members_success_response_matches_contract() {
    let status = StatusCode::OK;
    assert_eq!(status.as_u16(), 200);
    let fixture = list_fixture();
    let encoded = serde_json::to_value(&fixture).unwrap();
    assert_eq!(
        encoded,
        json!({"items": [
            {
                "account": {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
                    "kind": "local",
                    "username": "SYNTHETIC-OWNER",
                    "display_name": "Synthetic Owner"
                },
                "role": "owner",
                "added_by": {"id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "name": "synthetic-admin"},
                "added_at": "2026-12-19T08:22:00Z",
                "last_active_at": "2026-12-20T09:30:00Z",
                "etag": "\"member-0193e0a4\""
            },
            {
                "account": {
                    "id": "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08",
                    "kind": "sso",
                    "username": "SYNTHETIC-VIEWER",
                    "display_name": "Synthetic Viewer"
                },
                "role": "viewer",
                "added_at": "2026-12-21T10:00:00Z"
            }
        ], "next_page_token": "next-page", "total_size": 3})
    );
    assert_eq!(
        serde_json::from_value::<MemberList>(encoded.clone()).unwrap(),
        fixture
    );
    for field in ["items", "total_size"] {
        let mut value = encoded.clone();
        value.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "missing {field}"
        );
    }
    for field in ["account", "role", "added_at"] {
        let mut value = encoded.clone();
        value["items"][0].as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "missing member.{field}"
        );
    }
    for field in ["id", "kind", "username", "display_name"] {
        let mut value = encoded.clone();
        value["items"][0]["account"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "missing member.account.{field}"
        );
    }
    for field in ["id", "name"] {
        let mut value = encoded.clone();
        value["items"][0]["added_by"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "missing member.added_by.{field}"
        );
    }
    for (field, invalid) in [
        ("items", json!({})),
        ("total_size", json!("3")),
        ("next_page_token", json!(42)),
    ] {
        let mut value = encoded.clone();
        value[field] = invalid;
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "invalid {field}"
        );
    }
    for (field, invalid) in [
        ("account", json!(42)),
        ("role", json!("admin")),
        ("added_by", json!(42)),
        ("added_at", json!(42)),
        ("last_active_at", json!(42)),
        ("etag", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0][field] = invalid;
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "invalid member.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!(42)),
        ("kind", json!(false)),
        ("kind", json!("root")),
        ("username", json!(42)),
        ("display_name", json!(false)),
    ] {
        let mut value = encoded.clone();
        value["items"][0]["account"][field] = invalid;
        assert!(
            serde_json::from_value::<MemberList>(value).is_err(),
            "invalid member.account.{field}"
        );
    }
    // added_by and last_active_at are nullable; etag is a non-nullable
    // optional, so an explicit null is rejected.
    let mut nullable = encoded.clone();
    nullable["items"][0]["added_by"] = json!(null);
    nullable["items"][0]["last_active_at"] = json!(null);
    assert!(serde_json::from_value::<MemberList>(nullable).is_ok());
    let mut null_etag = encoded.clone();
    null_etag["items"][0]["etag"] = json!(null);
    assert!(serde_json::from_value::<MemberList>(null_etag).is_err());

    // Empty list: items is required and total_size is required; the page
    // token is absent or null on the last page.
    let empty = json!({"items": [], "total_size": 0, "next_page_token": null});
    let decoded = serde_json::from_value::<MemberList>(empty).unwrap();
    assert!(decoded.items.is_empty());
    assert_eq!(decoded.total_size, 0);
    assert_eq!(decoded.next_page_token, None);
    assert!(serde_json::from_value::<MemberList>(json!({"items": [], "total_size": 0})).is_ok());
    assert!(serde_json::from_value::<MemberList>(json!({"total_size": 0})).is_err());

    // The list carries account references only: each item exposes exactly the
    // declared properties and no serialized value contains credential
    // material.
    let mut keys: Vec<&str> = encoded["items"][0]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        [
            "account",
            "added_at",
            "added_by",
            "etag",
            "last_active_at",
            "role"
        ]
    );
    let rendered = serde_json::to_string(&encoded).unwrap().to_lowercase();
    for forbidden in ["password", "secret"] {
        assert!(
            !rendered.contains(forbidden),
            "response fixture carries {forbidden:?} material"
        );
    }

    // Declared response statuses: 200, 400, 401, 403, 404 and 429.
    assert_eq!(StatusCode::OK.as_u16(), 200);
    assert_eq!(StatusCode::BAD_REQUEST.as_u16(), 400);
    assert_eq!(StatusCode::UNAUTHORIZED.as_u16(), 401);
    assert_eq!(StatusCode::FORBIDDEN.as_u16(), 403);
    assert_eq!(StatusCode::NOT_FOUND.as_u16(), 404);
    assert_eq!(StatusCode::TOO_MANY_REQUESTS.as_u16(), 429);
}

#[test]
fn list_members_problem_responses_match_contract() {
    // listMembers declares 400, 401, 403, 404, 429 and a default ServerError;
    // the fixtures below cover the four declared problem bodies.
    // 401: no valid session cookie or bearer token. The contract also allows
    // SESSION_EXPIRED for an expired session.
    let unauthorized = Problem::new(
        "https://nephos.dev/problems/unauthenticated",
        "Unauthenticated",
        StatusCode::UNAUTHORIZED,
        ErrorCode::Unauthenticated,
    );
    // 403: PERMISSION_DENIED because the caller is below the viewer role floor
    // (x-min-role: viewer, T11).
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
