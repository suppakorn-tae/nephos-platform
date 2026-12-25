//! Verify the API and browser route boundaries.

use std::{
    fs,
    net::SocketAddr,
    time::{Duration, SystemTime},
};

use nephos_api::{
    router, router_with_static_dir,
    session::{FakeSessionExtractor, Session},
};
use serde_json::Value;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::oneshot,
    time::timeout,
};

#[tokio::test]
async fn root_routes_by_session() {
    let export = tempfile::tempdir().unwrap();
    fs::write(export.path().join("index.html"), "Export root").unwrap();
    fs::create_dir(export.path().join("projects")).unwrap();
    fs::write(export.path().join("projects/index.html"), "Projects entry").unwrap();

    let now = SystemTime::UNIX_EPOCH;
    let session = Session {
        account: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
        expires_at: now + Duration::from_secs(1),
    };
    for (session, expected_location) in [(None, "/sign-in/"), (Some(session), "/projects/")] {
        let app = router_with_static_dir(FakeSessionExtractor::new(session, now), export.path());
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let (stop, stopped) = oneshot::channel::<()>();
        let server = axum::serve(listener, app).with_graceful_shutdown(async {
            let _ = stopped.await;
        });
        let requests = async move {
            let _stop = stop;
            let root = get(address, "/?return_to=//example.invalid/").await;
            let (head, _) = root.split_once("\r\n\r\n").unwrap();
            assert!(head.starts_with("HTTP/1.1 303 "), "{head}");
            let location = head
                .lines()
                .find_map(|line| line.strip_prefix("location: "))
                .unwrap();
            assert_eq!(location, expected_location);
            if location == "/projects/" {
                let projects = get(address, location).await;
                let (head, body) = projects.split_once("\r\n\r\n").unwrap();
                assert!(head.starts_with("HTTP/1.1 200 "), "{head}");
                assert_eq!(body, "Projects entry");
            }
        };
        let (served, ()) = timeout(Duration::from_secs(5), async {
            tokio::join!(async { server.await }, requests)
        })
        .await
        .expect("requests and shutdown must finish");
        served.unwrap();
    }
}

#[tokio::test]
async fn injected_static_directory_keeps_browser_and_api_routes_separate() {
    let export = tempfile::tempdir().unwrap();
    let sign_in = "<!doctype html><title>Sign in</title>";
    fs::create_dir(export.path().join("sign-in")).unwrap();
    fs::write(export.path().join("sign-in/index.html"), sign_in).unwrap();
    fs::write(export.path().join("dashboard.css"), "body {}\n").unwrap();
    fs::create_dir(export.path().join("projects")).unwrap();
    fs::write(export.path().join("projects/index.html"), "Protected page").unwrap();
    fs::create_dir_all(export.path().join("api/v1")).unwrap();
    fs::write(export.path().join("api/v1/missing"), "Static file").unwrap();

    let app = router_with_static_dir(
        FakeSessionExtractor::new(None, SystemTime::UNIX_EPOCH),
        export.path(),
    );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let (stop, stopped) = oneshot::channel::<()>();
    let server = axum::serve(listener, app).with_graceful_shutdown(async {
        let _ = stopped.await;
    });
    let requests = async move {
        let _stop = stop;
        for (path, content_type, expected_body) in [
            ("/sign-in/", "text/html", sign_in),
            ("/dashboard.css", "text/css", "body {}\n"),
        ] {
            let response = get(address, path).await;
            let (head, body) = response.split_once("\r\n\r\n").unwrap();
            assert!(head.starts_with("HTTP/1.1 200 "), "{path}: {head}");
            assert!(
                head.lines()
                    .any(|line| line.strip_prefix("content-type: ") == Some(content_type)),
                "{head}"
            );
            assert_eq!(body, expected_body);
        }

        let missing = get(address, "/missing.js").await;
        assert!(missing.starts_with("HTTP/1.1 404 "), "{missing}");
        assert_eq!(missing.split_once("\r\n\r\n").unwrap().1, "");

        let api = get(address, "/api/v1/missing").await;
        assert!(api.starts_with("HTTP/1.1 404 "), "{api}");
        assert!(
            api.lines()
                .any(|line| line == "content-type: application/problem+json"),
            "{api}"
        );

        let projects = get(address, "/projects/").await;
        assert!(projects.starts_with("HTTP/1.1 303 "), "{projects}");
        let alias = get(address, "/%70rojects/index.html").await;
        assert!(alias.starts_with("HTTP/1.1 404 "), "{alias}");
    };

    let (served, ()) = timeout(Duration::from_secs(5), async {
        tokio::join!(async { server.await }, requests)
    })
    .await
    .expect("requests and shutdown must finish");
    served.unwrap();
}

#[tokio::test]
async fn unknown_api_path_returns_problem() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let (stop, stopped) = oneshot::channel::<()>();
    let server = nephos_api::serve(listener, async {
        let _ = stopped.await;
    });
    let request = async move {
        let _stop = stop;
        let mut api = Vec::new();
        for path in ["/api/v1", "/api/v1/", "/api/v1/missing"] {
            api.push(get(address, path).await);
        }
        (api, get(address, "/api/v10/missing.js").await)
    };

    let (served, (api, browser)) = timeout(Duration::from_secs(5), async {
        tokio::join!(server, request)
    })
    .await
    .expect("request and shutdown must finish");
    served.unwrap();
    for response in api {
        let (head, body) = response.split_once("\r\n\r\n").unwrap();
        assert!(head.starts_with("HTTP/1.1 404 "), "{head}");
        assert!(
            head.lines()
                .any(|line| line == "content-type: application/problem+json"),
            "{head}"
        );
        assert!(
            head.lines()
                .any(|line| line == "x-request-id: routing-test"),
            "{head}"
        );
        let problem: Value = serde_json::from_str(body).unwrap();
        assert_eq!(problem["status"], 404);
        assert_eq!(problem["code"], "NOT_FOUND");
        assert_eq!(problem["request_id"], "routing-test");
    }

    let (head, body) = browser.split_once("\r\n\r\n").unwrap();
    assert!(head.starts_with("HTTP/1.1 404 "), "{head}");
    assert!(
        head.lines()
            .any(|line| line == "content-type: text/html; charset=utf-8"),
        "{head}"
    );
    assert!(body.contains("<h1>Not Found</h1>"), "{body}");
}

#[tokio::test]
async fn protected_projects_redirect_safely() {
    let second = Duration::from_secs(1);
    let now = SystemTime::UNIX_EPOCH + 10 * second;
    for (expires_at, expected_status, expected_location) in [
        (None, 303, Some("/sign-in/")),
        (Some(now - second), 303, Some("/sign-in/")),
        (Some(now), 303, Some("/sign-in/")),
        (Some(now + second), 404, None),
    ] {
        let session = expires_at.map(|expires_at| Session {
            account: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07".into(),
            expires_at,
        });
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let (stop, stopped) = oneshot::channel::<()>();
        let server = axum::serve(listener, router(FakeSessionExtractor::new(session, now)))
            .with_graceful_shutdown(async {
                let _ = stopped.await;
            });
        let requests = async move {
            let _stop = stop;
            (
                get(address, "/projects/?return_to=//example.invalid/").await,
                get(address, "/healthz").await,
            )
        };

        let (served, (protected, anonymous)) = timeout(Duration::from_secs(5), async {
            tokio::join!(async { server.await }, requests)
        })
        .await
        .expect("requests and shutdown must finish");
        served.unwrap();

        let (head, body) = protected.split_once("\r\n\r\n").unwrap();
        assert!(
            head.starts_with(&format!("HTTP/1.1 {expected_status} ")),
            "expiry {expires_at:?}: {head}"
        );
        assert!(
            head.lines()
                .filter_map(|line| line.strip_prefix("location: "))
                .eq(expected_location)
        );
        if expected_location.is_some() {
            assert!(body.is_empty(), "{body}");
        }
        assert!(anonymous.starts_with("HTTP/1.1 200 "), "{anonymous}");
    }
}

async fn get(address: SocketAddr, path: &str) -> String {
    let mut connection = TcpStream::connect(address).await.unwrap();
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: localhost\r\nAccept: text/html\r\nX-Request-Id: routing-test\r\nConnection: close\r\n\r\n"
    );
    connection.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    connection.read_to_string(&mut response).await.unwrap();
    response
}
