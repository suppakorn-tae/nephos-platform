//! Serve the Nephos HTTP routes on a caller-owned listener.

pub mod problem;

use std::{future::Future, io};

use axum::{Router, http::StatusCode, routing::get};
use tokio::net::TcpListener;

/// Serve HTTP until shutdown resolves and active connections drain.
pub async fn serve(
    listener: TcpListener,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> io::Result<()> {
    let router = Router::new().route("/healthz", get(|| async { StatusCode::OK }));
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown)
        .await
}
