//! Initialize disposable stores from the authoritative Nephos schema.
use super::SqliteStore;
use crate::error::StoreError;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use std::{io, path::Path};

const SCHEMA: &str = include_str!("../../../../database/schema.sql");
const SCHEMA_VERSION: i64 = 6;

impl SqliteStore {
    /// Initialize a blank disposable SQLite file or leave a current one intact.
    /// Use `database/migrate.py` for historical snapshots.
    pub async fn migrate_disposable(path: impl AsRef<Path>) -> Result<(), StoreError> {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true)
            .foreign_keys(true);
        let mut connection = SqliteConnection::connect_with(&options).await?;
        // Reserve the writer before checking the version so two initializers serialize.
        let mut transaction = connection.begin_with("BEGIN IMMEDIATE").await?;
        let version: i64 = sqlx::query_scalar("PRAGMA user_version")
            .fetch_one(&mut *transaction)
            .await?;
        if version == SCHEMA_VERSION {
            return Ok(transaction.commit().await?);
        }

        let has_objects: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*')",
        )
        .fetch_one(&mut *transaction)
        .await?;
        if version != 0 || has_objects {
            return Err(StoreError(Box::new(io::Error::new(
                io::ErrorKind::InvalidData,
                format!("cannot initialize a non-blank SQLite store at schema version {version}"),
            ))));
        }

        sqlx::raw_sql(SCHEMA).execute(&mut *transaction).await?;
        Ok(transaction.commit().await?)
    }
}
