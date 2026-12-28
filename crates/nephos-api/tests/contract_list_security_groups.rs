//! Verify listSecurityGroups request and response fixtures against the API contract.

use axum::{
    http::{Method, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem, Violation};
use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use serde_json::{Value, json};

const PROJECT: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const GROUP: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const RULE: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10";
const VPC: &str = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09";

// The read-only GET requires at least the viewer role and has no request body.
struct ListSecurityGroupsRequest {
    method: Method,
    path: String,
    query: ListSecurityGroupsQuery,
    body: Option<()>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct GroupPath {
    #[serde(deserialize_with = "uuid")]
    project: String,
}

fn uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    let groups: Vec<_> = value.split('-').collect();
    if groups.len() != 5
        || !groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, len)| {
            group.len() == len && group.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
    {
        return Err(D::Error::custom("expected UUID string"));
    }
    Ok(value)
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
struct ListSecurityGroupsQuery {
    #[serde(
        default,
        deserialize_with = "page_size",
        skip_serializing_if = "Option::is_none"
    )]
    page_size: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    page_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "order_by",
        skip_serializing_if = "Option::is_none"
    )]
    order_by: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_uuid",
        skip_serializing_if = "Option::is_none"
    )]
    vpc: Option<String>,
}

fn present_non_null<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn page_size<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i64>, D::Error> {
    let value = i64::deserialize(deserializer)?;
    if !(1..=500).contains(&value) {
        return Err(D::Error::custom("page_size must be between 1 and 500"));
    }
    Ok(Some(value))
}

// Mirrors the shared OrderBy pattern ^[a-z_]+( (asc|desc))?$.
fn order_by<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    let value = String::deserialize(deserializer)?;
    let (field, direction) = match value.split_once(' ') {
        Some((field, direction)) => (field, Some(direction)),
        None => (value.as_str(), None),
    };
    if field.is_empty()
        || !field
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
        || !matches!(direction, None | Some("asc" | "desc"))
    {
        return Err(D::Error::custom("invalid order_by"));
    }
    Ok(Some(value))
}

fn optional_uuid<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    uuid(deserializer).map(Some)
}

fn port<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if value == 0 {
        return Err(D::Error::custom("port must be at least 1"));
    }
    Ok(value)
}

fn nullable_port<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Option<u16>>, D::Error> {
    #[derive(Deserialize)]
    struct Port(#[serde(deserialize_with = "port")] u16);
    Option::<Port>::deserialize(deserializer).map(|value| Some(value.map(|p| p.0)))
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Ingress,
    Egress,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Any,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Ref {
    #[serde(deserialize_with = "uuid")]
    id: String,
    name: String,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Rule {
    #[serde(deserialize_with = "uuid")]
    id: String,
    direction: Direction,
    protocol: Protocol,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_from: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "nullable_port",
        skip_serializing_if = "Option::is_none"
    )]
    port_to: Option<Option<u16>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    remote_cidr: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    remote_group: Option<Option<Ref>>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityGroup {
    #[serde(deserialize_with = "uuid")]
    id: String,
    vpc: Ref,
    name: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    description: Option<Option<String>>,
    is_default: bool,
    rules: Vec<Rule>,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    used_by: Option<Vec<Ref>>,
    created_at: String,
    #[serde(
        default,
        deserialize_with = "present_non_null",
        skip_serializing_if = "Option::is_none"
    )]
    etag: Option<String>,
    #[serde(flatten)]
    additional: serde_json::Map<String, Value>,
}

// SecurityGroupList combines Page with a required array of groups.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct SecurityGroupList {
    items: Vec<SecurityGroup>,
    total_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    next_page_token: Option<String>,
}

fn group_fixture() -> Value {
    json!({"id":GROUP,"vpc":{"id":VPC,"name":"synthetic-vpc"},"name":"synthetic-group",
        "description":null,"is_default":false,"rules":[{"id":RULE,"direction":"ingress",
        "protocol":"tcp","port_from":443,"port_to":443,"remote_cidr":"192.0.2.0/24",
        "remote_group":null,"description":"synthetic rule"}],"used_by":[],
        "created_at":"2026-12-19T08:22:00Z","etag":"\"group-v1\""})
}

#[test]
fn request_matches_contract() {
    let path = GroupPath {
        project: PROJECT.into(),
    };
    let encoded = serde_json::to_value(&path).unwrap();
    assert_eq!(encoded, json!({"project": PROJECT}));
    assert_eq!(serde_json::from_value::<GroupPath>(encoded).unwrap(), path);
    let request = ListSecurityGroupsRequest {
        method: Method::GET,
        path: format!("/api/v1/projects/{}/security-groups", path.project),
        query: ListSecurityGroupsQuery {
            page_size: Some(50),
            page_token: Some("synthetic-next-page".into()),
            order_by: Some("name asc".into()),
            vpc: Some(VPC.into()),
        },
        body: None,
    };
    assert_eq!(request.method, Method::GET);
    assert_eq!(
        request.path,
        format!("/api/v1/projects/{PROJECT}/security-groups")
    );
    assert!(request.body.is_none());
    let encoded = serde_json::to_value(&request.query).unwrap();
    assert_eq!(
        encoded,
        json!({"page_size":50,"page_token":"synthetic-next-page","order_by":"name asc","vpc":VPC})
    );
    assert_eq!(
        serde_json::from_value::<ListSecurityGroupsQuery>(encoded).unwrap(),
        request.query
    );
}

#[test]
fn query_accepts_optional_parameters_and_boundaries() {
    for query in [
        json!({}),
        json!({"page_size":1}),
        json!({"page_size":500}),
        json!({"page_token":""}),
        json!({"order_by":"name"}),
        json!({"order_by":"name asc"}),
        json!({"order_by":"created_at desc"}),
        json!({"vpc":VPC}),
    ] {
        let decoded = serde_json::from_value::<ListSecurityGroupsQuery>(query.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), query);
    }
}

#[test]
fn path_rejects_missing_and_invalid_project() {
    assert!(serde_json::from_value::<GroupPath>(json!({})).is_err());
    for invalid in [
        json!(null),
        json!(42),
        json!(false),
        json!(""),
        json!("not-a-uuid"),
        json!("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0"),
        json!("g193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07"),
    ] {
        assert!(serde_json::from_value::<GroupPath>(json!({"project":invalid})).is_err());
    }
}

#[test]
fn query_rejects_invalid_parameters() {
    for query in [
        json!({"page_size":0}),
        json!({"page_size":501}),
        json!({"page_size":1.5}),
        json!({"page_size":"50"}),
        json!({"page_size":null}),
        json!({"page_token":42}),
        json!({"page_token":null}),
        json!({"order_by":42}),
        json!({"order_by":null}),
        json!({"order_by":""}),
        json!({"order_by":"Name"}),
        json!({"order_by":"name2"}),
        json!({"order_by":"name sideways"}),
        json!({"order_by":"name  asc"}),
        json!({"vpc":null}),
        json!({"vpc":42}),
        json!({"vpc":""}),
        json!({"vpc":"not-a-uuid"}),
    ] {
        assert!(
            serde_json::from_value::<ListSecurityGroupsQuery>(query.clone()).is_err(),
            "invalid query {query}"
        );
    }
}

#[test]
fn success_response_matches_contract() {
    let fixture =
        json!({"items":[group_fixture()],"total_size":2,"next_page_token":"synthetic-next-page"});
    let decoded = serde_json::from_value::<SecurityGroupList>(fixture.clone()).unwrap();
    assert_eq!(serde_json::to_value(&decoded).unwrap(), fixture);
    let response = (
        StatusCode::OK,
        [(CONTENT_TYPE, "application/json")],
        serde_json::to_vec(&decoded).unwrap(),
    )
        .into_response();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/json");
    for page in [
        json!({"items":[],"total_size":0}),
        json!({"items":[],"total_size":0,"next_page_token":null}),
    ] {
        let decoded = serde_json::from_value::<SecurityGroupList>(page).unwrap();
        assert!(decoded.items.is_empty());
        assert_eq!(decoded.total_size, 0);
        assert_eq!(decoded.next_page_token, None);
    }
}

#[test]
fn group_list_rejects_invalid_shapes() {
    for value in [
        json!({"total_size":0}),
        json!({"items":[]}),
        json!({"items":{},"total_size":0}),
        json!({"items":[],"total_size":"0"}),
        json!({"items":[],"total_size":0,"next_page_token":42}),
    ] {
        assert!(serde_json::from_value::<SecurityGroupList>(value).is_err());
    }
    let fixture = group_fixture();
    for field in ["id", "vpc", "name", "is_default", "rules", "created_at"] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(item).is_err(),
            "missing {field}"
        );
    }
    for field in ["description", "used_by", "etag"] {
        let mut item = fixture.clone();
        item.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<SecurityGroup>(item).is_ok(),
            "optional {field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("vpc", json!({"id":"bad","name":"vpc"})),
        ("name", json!(42)),
        ("is_default", json!(null)),
        ("rules", json!({})),
        ("used_by", json!(null)),
        ("created_at", json!(42)),
        ("etag", json!(null)),
    ] {
        let mut item = fixture.clone();
        item[field] = invalid;
        assert!(
            serde_json::from_value::<SecurityGroup>(item).is_err(),
            "invalid {field}"
        );
    }
    for field in ["id", "direction", "protocol"] {
        let mut rule = fixture["rules"][0].clone();
        rule.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<Rule>(rule).is_err(),
            "missing rule.{field}"
        );
    }
    for (field, invalid) in [
        ("id", json!("bad")),
        ("direction", json!("other")),
        ("protocol", json!("other")),
        ("port_from", json!(0)),
        ("port_to", json!(65536)),
        ("remote_group", json!({"id":"bad","name":"group"})),
    ] {
        let mut rule = fixture["rules"][0].clone();
        rule[field] = invalid;
        assert!(
            serde_json::from_value::<Rule>(rule).is_err(),
            "invalid rule.{field}"
        );
    }
}

#[test]
fn problem_responses_match_contract() {
    // A missing or expired session yields 401. A caller below the viewer
    // role floor can receive 403, and a missing or hidden project yields 404.
    for (status, code, kind, title, expected_code) in [
        (
            400,
            ErrorCode::InvalidArgument,
            "invalid-argument",
            "Invalid Argument",
            "INVALID_ARGUMENT",
        ),
        (
            401,
            ErrorCode::Unauthenticated,
            "unauthenticated",
            "Unauthenticated",
            "UNAUTHENTICATED",
        ),
        (
            401,
            ErrorCode::SessionExpired,
            "session-expired",
            "Session Expired",
            "SESSION_EXPIRED",
        ),
        (
            403,
            ErrorCode::PermissionDenied,
            "permission-denied",
            "Permission Denied",
            "PERMISSION_DENIED",
        ),
        (
            403,
            ErrorCode::CsrfMismatch,
            "csrf-mismatch",
            "CSRF Mismatch",
            "CSRF_MISMATCH",
        ),
        (
            404,
            ErrorCode::NotFound,
            "not-found",
            "Not Found",
            "NOT_FOUND",
        ),
        (
            429,
            ErrorCode::RateLimited,
            "rate-limited",
            "Rate Limited",
            "RATE_LIMITED",
        ),
        (500, ErrorCode::Internal, "internal", "Internal", "INTERNAL"),
        (
            504,
            ErrorCode::DeadlineExceeded,
            "deadline-exceeded",
            "Deadline Exceeded",
            "DEADLINE_EXCEEDED",
        ),
    ] {
        let problem_type = format!("https://nephos.dev/problems/{kind}");
        let mut fixture = Problem::new(
            &problem_type,
            title,
            StatusCode::from_u16(status).unwrap(),
            code,
        );
        let mut expected = json!({
            "type": problem_type,
            "title": title,
            "status": status,
            "code": expected_code
        });
        match code {
            ErrorCode::InvalidArgument => {
                let message = "page_size must be between 1 and 500";
                fixture.violations = Some(vec![Violation {
                    field: None,
                    code,
                    message: message.into(),
                    limit: Some(500.into()),
                    requested: Some(501.into()),
                    used: None,
                }]);
                expected["violations"] = json!([{
                    "code": "INVALID_ARGUMENT",
                    "message": message,
                    "limit": 500,
                    "requested": 501
                }]);
            }
            ErrorCode::RateLimited => {
                fixture.retry_after_s = Some(30);
                expected["retry_after_s"] = json!(30);
            }
            _ => {}
        }
        let encoded = serde_json::to_value(&fixture).unwrap();
        assert_eq!(encoded, expected);
        assert_eq!(
            serde_json::from_value::<Problem>(encoded.clone()).unwrap(),
            fixture
        );
        let response = fixture.into_response();
        assert_eq!(response.status().as_u16(), status);
        assert_eq!(response.headers()[CONTENT_TYPE], "application/problem+json");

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
            ("status", json!("400")),
            ("code", json!("NOT_A_CODE")),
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
