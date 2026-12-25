//! Serve the Nephos HTTP routes on a caller-owned listener.

pub mod problem;
pub mod session;

use std::{future::Future, io, time::SystemTime};

use axum::{
    Router,
    http::{HeaderMap, StatusCode},
    response::Html,
    routing::get,
};
use tokio::net::TcpListener;

use problem::{ErrorCode, Problem, REQUEST_ID};
use session::{FakeSessionExtractor, Session};

/// Serve HTTP until shutdown resolves and active connections drain.
pub async fn serve(
    listener: TcpListener,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> io::Result<()> {
    let router = router(FakeSessionExtractor::new(None, SystemTime::UNIX_EPOCH));
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown)
        .await
}

/// Build the HTTP routes with a deterministic browser session extractor.
pub fn router(sessions: FakeSessionExtractor) -> Router {
    let api = Router::new().fallback(api_not_found);
    Router::new()
        .route("/healthz", get(|| async { StatusCode::OK }))
        .route("/projects/", get(projects))
        .nest_service("/api/v1", api)
        .fallback(browser_not_found)
        .with_state(sessions)
}

async fn projects(_session: Session) -> (StatusCode, Html<&'static str>) {
    browser_not_found().await
}

async fn api_not_found(headers: HeaderMap) -> Problem {
    let problem = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    );
    match headers.get(REQUEST_ID) {
        Some(request_id) => problem.with_request_id(request_id),
        None => problem,
    }
}

async fn browser_not_found() -> (StatusCode, Html<&'static str>) {
    (
        StatusCode::NOT_FOUND,
        Html(
            r#"<!doctype html><html lang="en"><meta charset="utf-8"><title>Not Found</title><h1>Not Found</h1></html>"#,
        ),
    )
}
