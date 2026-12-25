//! Extract a deterministic session for protected browser routes.

use std::time::SystemTime;

use axum::{extract::FromRequestParts, http::request::Parts, response::Redirect};

/// The account identity and expiration needed by the browser guard.
#[derive(Clone)]
pub struct Session {
    /// Account identifier from the session's account summary.
    pub account: String,
    pub expires_at: SystemTime,
}

/// Supplies a fixed session and clock for an isolated router.
#[derive(Clone)]
pub struct FakeSessionExtractor {
    session: Option<Session>,
    now: SystemTime,
}

impl FakeSessionExtractor {
    pub fn new(session: Option<Session>, now: SystemTime) -> Self {
        Self { session, now }
    }
}

impl FromRequestParts<FakeSessionExtractor> for Session {
    type Rejection = Redirect;

    async fn from_request_parts(
        _: &mut Parts,
        sessions: &FakeSessionExtractor,
    ) -> Result<Self, Self::Rejection> {
        sessions
            .session
            .as_ref()
            .filter(|session| session.expires_at > sessions.now)
            .cloned()
            .ok_or_else(|| Redirect::to("/sign-in/"))
    }
}
