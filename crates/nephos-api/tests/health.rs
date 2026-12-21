//! Exercise HTTP startup and graceful shutdown on a disposable listener.

use std::{io, time::Duration};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::oneshot,
    time::timeout,
};

#[tokio::test]
async fn health_smoke() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let (stop, stopped) = oneshot::channel::<()>();

    let server = nephos_api::serve(listener, async {
        let _ = stopped.await;
    });
    let probe = async move {
        // Dropping the sender shuts down the server even if the request fails.
        let _stop = stop;
        let mut connection = TcpStream::connect(address).await?;
        connection
            .write_all(b"GET /healthz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
            .await?;
        let mut response = String::new();
        connection.read_to_string(&mut response).await?;
        Ok::<_, io::Error>(response)
    };

    let (served, response) = timeout(Duration::from_secs(5), async {
        tokio::join!(server, probe)
    })
    .await
    .expect("health request and shutdown must finish");
    served.expect("server must shut down successfully");
    let response = response.expect("health request must complete");
    assert!(response.starts_with("HTTP/1.1 200 "), "{response}");
}
