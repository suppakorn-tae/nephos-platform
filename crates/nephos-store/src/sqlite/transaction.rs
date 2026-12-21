//! Pin a read transaction before checking permissions or querying resources.
use super::{SqliteSnapshot, SqliteStore};
use crate::{error::StoreError, store::Store};

impl Store for SqliteStore {
    type Error = StoreError;
    type Snapshot = SqliteSnapshot;

    async fn snapshot(&self) -> Result<SqliteSnapshot, StoreError> {
        let mut transaction = self.pool.begin().await?;
        // The first SELECT pins the SQLite read view, even before any project query.
        let index = sqlx::query_scalar("SELECT raft_index FROM store_applied WHERE id = 1")
            .fetch_one(&mut *transaction)
            .await?;
        Ok(SqliteSnapshot { transaction, index })
    }
}
