//! Keep backend diagnostics available to the caller without exposing a driver API.
use std::{error::Error, fmt};

#[derive(Debug)]
pub struct StoreError(pub(crate) Box<dyn Error + Send + Sync>);

impl fmt::Display for StoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("could not read the Nephos store")
    }
}

impl Error for StoreError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        Some(self.0.as_ref())
    }
}
