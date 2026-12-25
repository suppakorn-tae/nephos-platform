//! Encode Nephos API errors as RFC 9457 problem details.

use axum::{
    http::{HeaderValue, StatusCode, header::CONTENT_TYPE},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};

pub(crate) const REQUEST_ID: &str = "x-request-id";

/// Stable machine-readable error codes from the OpenAPI contract.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    InvalidArgument,
    Unauthenticated,
    SessionExpired,
    CsrfMismatch,
    PermissionDenied,
    NotFound,
    AlreadyExists,
    Conflict,
    PreconditionFailed,
    PreconditionRequired,
    IdempotencyKeyReused,
    FailedPrecondition,
    QuotaExceeded,
    ProjectLimitReached,
    ProjectCreationDisabled,
    NoCapacity,
    NodeUnavailable,
    PoolFull,
    RangeReserved,
    RangeOverlap,
    ResourceInUse,
    ProjectNotEmpty,
    DevicePinned,
    ResizeNeedsStop,
    ResizeNeedsRestart,
    UnsupportedRecordType,
    UnsafeLeaseTiming,
    ClusterReadOnly,
    NotLeader,
    RateLimited,
    Unavailable,
    DeadlineExceeded,
    Internal,
}

/// A field or rule violation included in a problem response.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub struct Violation {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    pub code: ErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit: Option<serde_json::Number>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub requested: Option<serde_json::Number>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub used: Option<serde_json::Number>,
}

/// The OpenAPI problem body and the status for its HTTP response.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub struct Problem {
    #[serde(rename = "type")]
    pub problem_type: String,
    pub title: String,
    #[serde(with = "status_number")]
    pub status: StatusCode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instance: Option<String>,
    pub code: ErrorCode,
    #[serde(skip_serializing_if = "Option::is_none")]
    request_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub violations: Option<Vec<Violation>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_after_s: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub operation_id: Option<String>,
}

impl Problem {
    /// Construct a problem with the required fields from the OpenAPI contract.
    pub fn new(
        problem_type: impl Into<String>,
        title: impl Into<String>,
        status: StatusCode,
        code: ErrorCode,
    ) -> Self {
        Self {
            problem_type: problem_type.into(),
            title: title.into(),
            status,
            detail: None,
            instance: None,
            code,
            request_id: None,
            violations: None,
            retry_after_s: None,
            operation_id: None,
        }
    }

    /// Carry the caller's request ID into the problem body and response header.
    pub fn with_request_id(mut self, request_id: &HeaderValue) -> Self {
        self.request_id = request_id.to_str().ok().map(str::to_owned);
        self
    }
}

impl IntoResponse for Problem {
    fn into_response(self) -> Response {
        let Ok(body) = serde_json::to_vec(&self) else {
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        };
        let mut response = (
            self.status,
            [(
                CONTENT_TYPE,
                HeaderValue::from_static("application/problem+json"),
            )],
            body,
        )
            .into_response();
        if let Some(request_id) = self
            .request_id
            .and_then(|id| HeaderValue::try_from(id).ok())
        {
            response.headers_mut().insert(REQUEST_ID, request_id);
        }
        response
    }
}

mod status_number {
    use axum::http::StatusCode;
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    pub(super) fn serialize<S: Serializer>(
        status: &StatusCode,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        serializer.serialize_u16(status.as_u16())
    }

    pub(super) fn deserialize<'de, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<StatusCode, D::Error> {
        StatusCode::from_u16(u16::deserialize(deserializer)?).map_err(D::Error::custom)
    }
}
