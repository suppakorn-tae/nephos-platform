//! Verify Orb access metadata on fresh, upgraded and restored SQLite stores.
use super::DisposableDirectory;
use crate::store::SqliteStore;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use std::path::Path;

const MIGRATIONS_TO_V7: &[&str] = &[
    include_str!("../../../../../database/migrations/000_legacy.sql"),
    include_str!("../../../../../database/migrations/001_workload_hostname.sql"),
    include_str!("../../../../../database/migrations/002_vpc_hostname_guards.sql"),
    include_str!("../../../../../database/migrations/003_vpc_attachments.sql"),
    include_str!("../../../../../database/migrations/004_project_names.sql"),
    include_str!("../../../../../database/migrations/005_backup_destinations.sql"),
    include_str!("../../../../../database/migrations/006_backup_manifest.sql"),
    include_str!("../../../../../database/migrations/007_sign_in_methods.sql"),
];
const SAVED_KEY: &str = "00000000-0000-4000-8000-000000000005";
const INSERT_SAVED_KEY: &str = "
    INSERT INTO ssh_key (id, account_id, name, public_key, fingerprint, created_at)
    SELECT ?, id, 'lab', 'ssh-ed25519 fixture', 'SHA256:fixture', 1 FROM account";

type AccessRow = (String, i64, Option<bool>, Option<bool>, Option<String>);

async fn access_rows(db: &mut SqliteConnection) -> Result<Vec<AccessRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT w.name, w.has_console_password, w.has_ssh_password, w.console_autologin, k.ssh_key_id
         FROM workload w LEFT JOIN workload_ssh_key k ON k.workload_id = w.id
         WHERE w.name <> 'test'
         ORDER BY w.name",
    )
    .fetch_all(db)
    .await
}

async fn assert_restored_access(
    path: &Path,
    expected: &[AccessRow],
) -> Result<(), Box<dyn std::error::Error>> {
    let source = SqliteStore::open(path).await?;
    let copy = path.with_file_name("restored.sqlite");
    source.restore_disposable(&copy).await?;
    let mut restored = SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(copy)
            .foreign_keys(true),
    )
    .await?;
    assert_eq!(access_rows(&mut restored).await?.as_slice(), expected);
    assert!(
        sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut restored)
            .await?
            .is_none()
    );
    restored.close().await?;
    source.pool.close().await;
    Ok(())
}

#[tokio::test]
async fn fresh_orb_access_selections_and_foreign_keys() -> Result<(), Box<dyn std::error::Error>> {
    let directory = DisposableDirectory::new()?;
    let path = directory.0.join("fresh.sqlite");
    SqliteStore::migrate_disposable(&path).await?;
    let mut db = SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(&path)
            .foreign_keys(true),
    )
    .await?;
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&mut db)
        .await?;
    sqlx::query("UPDATE node SET cpu_threads = 8")
        .execute(&mut db)
        .await?;
    sqlx::query(INSERT_SAVED_KEY)
        .bind(SAVED_KEY)
        .execute(&mut db)
        .await?;

    for (suffix, name, has_key, has_password, autologin) in [
        (6, "key-only", true, false, true),
        (7, "password-only", false, true, true),
        (8, "both", true, true, false),
    ] {
        let id = format!("00000000-0000-4000-8000-{suffix:012}");
        sqlx::query(
            "INSERT INTO workload (id, project_id, name, hostname, millivcpu, ram_mib,
                max_millivcpu, max_ram_mib, home_node_id, created_at, updated_at,
                has_ssh_password, console_autologin)
             SELECT ?, p.id, ?, ?, 1000, 512, 1000, 512, n.id, 1, 1, ?, ?
             FROM project p CROSS JOIN node n WHERE p.name = 'lab'",
        )
        .bind(&id)
        .bind(name)
        .bind(name)
        .bind(has_password)
        .bind(autologin)
        .execute(&mut db)
        .await?;
        if has_key {
            sqlx::query("INSERT INTO workload_ssh_key VALUES (?, ?)")
                .bind(&id)
                .bind(SAVED_KEY)
                .execute(&mut db)
                .await?;
        }
    }
    let expected: [AccessRow; 3] = [
        (
            "both".into(),
            0,
            Some(true),
            Some(false),
            Some(SAVED_KEY.into()),
        ),
        (
            "key-only".into(),
            0,
            Some(false),
            Some(true),
            Some(SAVED_KEY.into()),
        ),
        ("password-only".into(), 0, Some(true), Some(true), None),
    ];
    assert_eq!(access_rows(&mut db).await?, expected);

    for (sql, key) in [
        (
            "INSERT INTO workload_ssh_key VALUES ('missing', ?)",
            SAVED_KEY,
        ),
        (
            "INSERT INTO workload_ssh_key SELECT id, ? FROM workload WHERE name = 'both'",
            "missing",
        ),
    ] {
        let error = sqlx::query(sql)
            .bind(key)
            .execute(&mut db)
            .await
            .unwrap_err();
        assert!(
            error
                .as_database_error()
                .is_some_and(|e| e.is_foreign_key_violation())
        );
    }
    for sql in [
        "UPDATE workload SET has_ssh_password = 2 WHERE name = 'both'",
        "UPDATE workload SET console_autologin = -1 WHERE name = 'both'",
    ] {
        let error = sqlx::query(sql).execute(&mut db).await.unwrap_err();
        assert!(
            error
                .as_database_error()
                .is_some_and(|e| e.is_check_violation())
        );
    }
    db.close().await?;
    assert_restored_access(&path, &expected).await
}

#[tokio::test]
async fn upgraded_orb_access_preserves_legacy_guests_on_restore()
-> Result<(), Box<dyn std::error::Error>> {
    let directory = DisposableDirectory::new()?;
    let path = directory.0.join("legacy.sqlite");
    let options = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true)
        .foreign_keys(true);
    let mut db = SqliteConnection::connect_with(&options).await?;
    for migration in MIGRATIONS_TO_V7 {
        sqlx::raw_sql(*migration).execute(&mut db).await?;
    }
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&mut db)
        .await?;
    sqlx::raw_sql(
        "PRAGMA user_version = 7;
         UPDATE workload SET name = 'legacy-off' WHERE project_id = (SELECT id FROM project WHERE name = 'lab');
         UPDATE workload SET name = 'legacy-on', has_console_password = 1 WHERE name = 'test';",
    )
    .execute(&mut db)
    .await?;
    sqlx::query(INSERT_SAVED_KEY)
        .bind(SAVED_KEY)
        .execute(&mut db)
        .await?;
    sqlx::query("INSERT INTO workload_ssh_key SELECT id, ? FROM workload WHERE name = 'legacy-on'")
        .bind(SAVED_KEY)
        .execute(&mut db)
        .await?;

    // The offline runner applies the SQL and stamps the version in one transaction.
    let mut upgrade = db.begin().await?;
    sqlx::raw_sql(include_str!(
        "../../../../../database/migrations/008_orb_access.sql"
    ))
    .execute(&mut *upgrade)
    .await?;
    sqlx::query("PRAGMA user_version = 8")
        .execute(&mut *upgrade)
        .await?;
    upgrade.commit().await?;
    let expected: [AccessRow; 2] = [
        ("legacy-off".into(), 0, None, None, None),
        ("legacy-on".into(), 1, None, None, Some(SAVED_KEY.into())),
    ];
    assert_eq!(access_rows(&mut db).await?, expected);
    db.close().await?;

    assert_restored_access(&path, &expected).await
}
