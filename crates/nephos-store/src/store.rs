//! Backend-independent store entry point and public read operations.
use std::future::Future;

pub use crate::snapshot::{Project, ProjectSummary, Snapshot};
pub use crate::sqlite::{SqliteSnapshot, SqliteStore};

pub trait Store {
    type Error;
    type Snapshot: Snapshot<Error = Self::Error>;

    /// Open a read view at the locally applied revision.
    fn snapshot(&self) -> impl Future<Output = Result<Self::Snapshot, Self::Error>> + Send;
}
