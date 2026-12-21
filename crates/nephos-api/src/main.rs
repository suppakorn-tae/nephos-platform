//! Bind the Nephos API listener and serve until interrupted.

use std::{io, net::SocketAddr};

use tokio::{net::TcpListener, signal};

#[tokio::main(flavor = "current_thread")]
async fn main() -> io::Result<()> {
    let address = SocketAddr::from(([127, 0, 0, 1], 8080));
    let listener = TcpListener::bind(address)
        .await
        .map_err(|error| io::Error::new(error.kind(), format!("bind {address}: {error}")))?;

    nephos_api::serve(listener, async {
        if let Err(error) = signal::ctrl_c().await {
            eprintln!("listen for Ctrl-C: {error}");
        }
    })
    .await
}
