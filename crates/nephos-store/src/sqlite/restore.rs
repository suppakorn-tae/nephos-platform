//! Copy a coherent applied revision into a disposable SQLite database.
use super::SqliteStore;
use crate::error::StoreError;
use std::{io, path::Path};

impl SqliteStore {
    /// Restore the currently committed rows and applied revision into a writable WAL database.
    /// Use a fresh path in a private disposable directory. The caller owns cleanup,
    /// including after an error. Open the destination for reads after restore succeeds.
    pub async fn restore_disposable(
        &self,
        destination: impl AsRef<Path>,
    ) -> Result<(), StoreError> {
        // An absolute filename keeps SQLite from interpreting a relative path as a URI.
        let path = std::path::absolute(destination).map_err(|error| StoreError(Box::new(error)))?;
        let filename = path.to_str().ok_or_else(|| {
            StoreError(Box::new(io::Error::new(
                io::ErrorKind::InvalidInput,
                "restore destination must be a UTF-8 path",
            )))
        })?;

        // SQLite reads the rows and applied marker in one snapshot, including committed WAL data.
        sqlx::query("VACUUM INTO ?")
            .bind(filename)
            .execute(&self.pool)
            .await?;
        Self::migrate_disposable(path).await
    }
}
