//! Serve the Nephos HTTP routes on a caller-owned listener.

pub mod problem;
pub mod session;

use std::{env, future::Future, io, path::Path, time::SystemTime};

use axum::{
    Router,
    extract::{Path as RoutePath, Request},
    http::{HeaderMap, StatusCode},
    middleware::{Next, from_fn},
    response::{Html, IntoResponse, Response},
    routing::{get, get_service},
};
use tokio::net::TcpListener;
use tower_http::services::ServeDir;

use problem::{ErrorCode, Problem, REQUEST_ID};
use session::{FakeSessionExtractor, Session};

/// Serve HTTP until shutdown resolves and active connections drain.
/// Set `NEPHOS_STATIC_DIR` to a trusted dashboard export directory to serve it.
pub async fn serve(
    listener: TcpListener,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> io::Result<()> {
    let sessions = FakeSessionExtractor::new(None, SystemTime::UNIX_EPOCH);
    let router = match env::var_os("NEPHOS_STATIC_DIR").filter(|directory| !directory.is_empty()) {
        Some(directory) => router_with_static_dir(sessions, directory),
        None => router(sessions),
    };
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

/// Build the HTTP routes with a caller-supplied, trusted dashboard export.
pub fn router_with_static_dir(
    sessions: FakeSessionExtractor,
    directory: impl AsRef<Path>,
) -> Router {
    let assets = ServeDir::new(directory);
    router(sessions)
        .route("/", get_service(assets.clone()))
        .route("/{*path}", get_service(assets).layer(from_fn(public_asset)))
}

async fn public_asset(
    RoutePath(path): RoutePath<String>,
    request: Request,
    next: Next,
) -> Response {
    // Keep the export's direct file URLs from bypassing the Projects session guard.
    if Path::new(path.trim_start_matches('/')).starts_with("projects") {
        return StatusCode::NOT_FOUND.into_response();
    }
    next.run(request).await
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
