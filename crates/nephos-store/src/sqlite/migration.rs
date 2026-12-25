//! Initialize disposable stores from the authoritative Nephos schema.
use super::SqliteStore;
use crate::error::StoreError;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use std::{io, path::Path};

const SCHEMA: &str = include_str!("../../../../database/schema.sql");
const SCHEMA_VERSION: i64 = 6;

impl SqliteStore {
    /// Initialize a disposable SQLite file in WAL mode, preserving any current schema and rows.
    /// Call before opening the disposable replica for reads.
    /// Use `database/migrate.py` for historical snapshots.
    pub async fn migrate_disposable(path: impl AsRef<Path>) -> Result<(), StoreError> {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true)
            .foreign_keys(true)
            .pragma("locking_mode", "EXCLUSIVE");
        let mut connection = SqliteConnection::connect_with(&options).await?;
        // Hold the initialization lock through the journal mode change after commit.
        let mut transaction = connection.begin_with("BEGIN EXCLUSIVE").await?;
        let version: i64 = sqlx::query_scalar("PRAGMA user_version")
            .fetch_one(&mut *transaction)
            .await?;
        if version != SCHEMA_VERSION {
            let has_objects: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*')",
            )
            .fetch_one(&mut *transaction)
            .await?;
            if version != 0 || has_objects {
                return Err(StoreError(Box::new(io::Error::new(
                    io::ErrorKind::InvalidData,
                    format!(
                        "cannot initialize a non-blank SQLite store at schema version {version}"
                    ),
                ))));
            }

            sqlx::raw_sql(SCHEMA).execute(&mut *transaction).await?;
        }
        transaction.commit().await?;

        // Changing journal mode requires leaving the schema transaction first.
        // WAL lets the writer commit while readers hold their applied revision.
        let mode: String = sqlx::query_scalar("PRAGMA journal_mode = WAL")
            .fetch_one(&mut connection)
            .await?;
        if mode != "wal" {
            return Err(StoreError(Box::new(io::Error::other(format!(
                "disposable SQLite store could not enable WAL (journal mode: {mode})"
            )))));
        }
        Ok(connection.close().await?)
    }
}
