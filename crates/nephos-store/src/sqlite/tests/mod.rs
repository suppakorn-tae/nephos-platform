//! Exercise snapshot isolation and access changes against the real schema.
use super::*;
use crate::store::Store;
use sqlx::sqlite::SqliteJournalMode;
use std::time::Duration;

struct DisposableDirectory(std::path::PathBuf);

impl Drop for DisposableDirectory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

impl DisposableDirectory {
    fn new() -> Result<Self, Box<dyn std::error::Error>> {
        let directory = std::env::temp_dir().join(format!(
            "nephos-store-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)?
                .as_nanos()
        ));
        std::fs::create_dir(&directory)?;
        Ok(Self(directory))
    }
}

#[tokio::test]
async fn migration_rerun_preserves_version_and_rows() -> Result<(), Box<dyn std::error::Error>> {
    let directory = DisposableDirectory::new()?;
    let path = directory.0.join("store.sqlite");

    SqliteStore::migrate_disposable(&path).await?;
    let pool = SqlitePool::connect_with(SqliteConnectOptions::new().filename(&path)).await?;
    let version: i64 = sqlx::query_scalar("PRAGMA user_version")
        .fetch_one(&pool)
        .await?;
    assert_eq!(version, 8);
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&pool)
        .await?;
    let projects = || {
        sqlx::query_as::<_, (String, String, i64)>(
            "SELECT id, name, created_at FROM project ORDER BY id",
        )
    };
    let before = projects().fetch_all(&pool).await?;
    assert_eq!(before.len(), 2);
    pool.close().await;

    SqliteStore::migrate_disposable(&path).await?;
    let pool = SqlitePool::connect_with(SqliteConnectOptions::new().filename(&path)).await?;
    let after_version: i64 = sqlx::query_scalar("PRAGMA user_version")
        .fetch_one(&pool)
        .await?;
    assert_eq!(after_version, version);
    assert_eq!(projects().fetch_all(&pool).await?, before);
    pool.close().await;
    Ok(())
}

#[tokio::test]
async fn removal_is_visible_at_the_next_snapshot() -> Result<(), Box<dyn std::error::Error>> {
    let file = std::env::temp_dir().join(format!(
        "nephos-read-{}-{}.db",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    SqliteStore::migrate_disposable(&file).await?;
    let pool = SqlitePool::connect_with(
        SqliteConnectOptions::new()
            .filename(&file)
            .busy_timeout(Duration::ZERO),
    )
    .await?;
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&pool)
        .await?;
    let project = "00000000-0000-4000-8000-000000000002";
    let private = "00000000-0000-4000-8000-000000000003";
    let store = SqliteStore::open(&file).await?;
    let id = "00000000-0000-4000-8000-000000000001";
    let mut first = store.snapshot().await?;
    assert_eq!(first.raft_index(), 0);
    let rows = first.projects_for(id).await?;
    assert_eq!(rows.len(), 1);
    let summary = Some(ProjectSummary {
        orbs: 1,
        volumes: 1,
        vpcs: 1,
        last_activity_ms: Some(42),
    });
    assert_eq!(first.project_summary(id, project).await?, summary);
    assert_eq!(first.project_summary(id, private).await?, None);
    assert_eq!(first.project_summary("unknown", project).await?, None);
    assert_eq!(rows[0].name, "lab");
    assert!(first.projects_for("unknown").await?.is_empty());
    let mut write = pool.begin().await?;
    sqlx::query("DELETE FROM project_member")
        .execute(&mut *write)
        .await?;
    sqlx::query("UPDATE store_applied SET raft_index=1")
        .execute(&mut *write)
        .await?;
    write.commit().await?;
    assert_eq!(first.projects_for(id).await?, rows);
    assert_eq!(first.raft_index(), 0);
    let mut second = store.snapshot().await?;
    assert_eq!(second.raft_index(), 1);
    assert!(second.projects_for(id).await?.is_empty());
    assert_eq!(first.project_summary(id, project).await?, summary);
    assert_eq!(second.project_summary(id, project).await?, None);
    assert!(
        sqlx::query("UPDATE store_applied SET raft_index=2")
            .execute(&store.pool)
            .await
            .is_err()
    );
    drop((first, second));
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
}
mod naming;
mod orb_access;
mod proposal;
mod restore;
