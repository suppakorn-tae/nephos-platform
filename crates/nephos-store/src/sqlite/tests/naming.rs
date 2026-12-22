//! Force competing requests to read the same index before either can write.
use super::*;
use crate::naming::*;
use tokio::sync::Barrier;

const PROJECT: &str = "00000000-0000-4000-8000-000000000002";
const OTHER: &str = "00000000-0000-4000-8000-000000000003";
const NOW: i64 = 1_785_527_459_000;

fn request(key: &str) -> CreateRequest<'_> {
    CreateRequest {
        scope: Scope::SecurityGroup { vpc: PROJECT },
        name: None,
        account: "00000000-0000-4000-8000-000000000001",
        key,
        request_sha256: &[1; 32],
        now_ms: NOW,
    }
}

// The fake transport performs a real conditional commit on a disposable database.
// Only the leader chooses the UUID and name. Replay uses the exact proposal.
async fn apply(pool: &SqlitePool, key: &str, p: &Proposal) -> Result<Applied, sqlx::Error> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let index = sqlx::query_scalar("SELECT raft_index FROM store_applied WHERE id=1")
        .fetch_one(&mut *tx)
        .await?;
    let Some(identity) = p.identity_at(index) else {
        tx.rollback().await?;
        return Ok(Applied::Stale);
    };
    sqlx::query("UPDATE store_applied SET raft_index=raft_index+1 WHERE id=1")
        .execute(&mut *tx)
        .await?;
    let id = identity.id.to_string();
    sqlx::query("INSERT INTO security_group(id,vpc_id,name,created_at) VALUES(?,?,?,?)")
        .bind(&id)
        .bind(PROJECT)
        .bind(&identity.name)
        .bind(NOW)
        .execute(&mut *tx)
        .await?;
    let body = format!("{} {}", id, identity.name).into_bytes();
    sqlx::query("INSERT INTO idempotency_key VALUES(?,?,?,201,?,?,?)")
        .bind(request(key).account)
        .bind(key)
        .bind(&[1u8; 32][..])
        .bind(&body)
        .bind(NOW)
        .bind(NOW + 60000)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Applied::Committed(Response { status: 201, body }))
}

async fn compete(store: &SqliteStore, pool: &SqlitePool, barrier: &Barrier, key: &str) -> Response {
    let mut id = None;
    store
        .create_named(request(key), |p| {
            let first = id.is_none();
            assert_eq!(*id.get_or_insert(p.identity.id), p.identity.id);
            async move {
                if first {
                    barrier.wait().await;
                }
                apply(pool, key, &p).await
            }
        })
        .await
        .unwrap()
}

async fn fixture() -> Result<(SqliteStore, SqlitePool, std::path::PathBuf), sqlx::Error> {
    let file = std::env::temp_dir().join(format!(
        "nephos-names-{}.db",
        ResourceIdentity::new(ResourceKind::Orb, None, |_| false).id
    ));
    let pool = SqlitePool::connect_with(
        SqliteConnectOptions::new()
            .filename(&file)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal),
    )
    .await?;
    sqlx::raw_sql(include_str!("../../../../../database/schema.sql"))
        .execute(&pool)
        .await?;
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&pool)
        .await?;
    Ok((SqliteStore::open(&file).await.unwrap(), pool, file))
}

#[tokio::test]
async fn simultaneous_creates_and_lost_response() -> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    let barrier = Barrier::new(3);
    let (a, b, c) = tokio::join!(
        compete(&store, &pool, &barrier, "a"),
        compete(&store, &pool, &barrier, "b"),
        compete(&store, &pool, &barrier, "c")
    );
    let names: Vec<String> = sqlx::query_scalar("SELECT name FROM security_group ORDER BY name")
        .fetch_all(&pool)
        .await?;
    assert_eq!(
        names,
        [
            "sg-20260731-1950",
            "sg-20260731-1950-1",
            "sg-20260731-1950-2"
        ]
    );
    for (key, expected) in [("a", a), ("b", b), ("c", c)] {
        let mut retry = request(key);
        retry.now_ms += 2000;
        let cached = store.create_named(retry, never).await.unwrap();
        assert_eq!(cached, expected);
        retry.request_sha256 = &[2; 32];
        assert!(matches!(
            store.create_named(retry, never).await,
            Err(CreateError::KeyConflict)
        ));
    }
    let barrier = Barrier::new(2);
    let (left, right) = tokio::join!(
        compete(&store, &pool, &barrier, "same"),
        compete(&store, &pool, &barrier, "same")
    );
    assert_eq!(left, right);
    assert_eq!(store.snapshot().await?.index, 4);
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
}

async fn never(_: Proposal) -> Result<Applied, ()> {
    panic!("unexpected submission")
}

#[tokio::test]
async fn project_names_and_shared_dns_are_independent() -> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    sqlx::query("INSERT INTO vpc_share VALUES(?,?,NULL,1)")
        .bind(PROJECT)
        .bind(OTHER)
        .execute(&pool)
        .await?;
    sqlx::query("INSERT INTO subnet VALUES(?,?,'sub','10.0.0.0/25','10.0.0.1',1)")
        .bind(PROJECT)
        .bind(PROJECT)
        .execute(&pool)
        .await?;
    sqlx::query("UPDATE workload SET name='renamed',hostname='still-in-dns' WHERE id=?")
        .bind(OTHER)
        .execute(&pool)
        .await?;
    sqlx::query("INSERT INTO nic VALUES(?,?,?,'10.0.0.2','52:54:00:00:00:01')")
        .bind(OTHER)
        .bind(OTHER)
        .bind(PROJECT)
        .execute(&pool)
        .await?;
    let mut req = request("check");
    for (scope, name) in [
        (
            Scope::Orb {
                project: PROJECT,
                vpc: PROJECT,
            },
            "still-in-dns",
        ),
        (
            Scope::Cube {
                project: PROJECT,
                vpc: PROJECT,
            },
            "test",
        ),
        (
            Scope::Spark {
                project: PROJECT,
                vpc: PROJECT,
            },
            "test",
        ),
        (Scope::Vpc { project: PROJECT }, "network"),
        (Scope::Subnet { vpc: PROJECT }, "sub"),
    ] {
        req.scope = scope;
        req.name = Some(name);
        assert!(matches!(
            store.create_named(req, never).await,
            Err(CreateError::NameConflict)
        ));
    }
    req.scope = Scope::SecurityGroup { vpc: PROJECT };
    let mut calls = 0;
    let result = store
        .create_named(req, |p| {
            calls += 1;
            assert_eq!(p.identity.name, "sub");
            async { Err("lost response") }
        })
        .await;
    assert!(matches!(
        result,
        Err(CreateError::Transport("lost response"))
    ));
    assert_eq!(calls, 1);
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
}

#[tokio::test]
async fn failed_create_rolls_back_and_replay_uses_the_leader_identity()
-> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    let (replica, other, path) = fixture().await?;
    let mut saved = None;
    let _ = store
        .create_named(request("replay"), |p| {
            saved = Some(p);
            async { Err(()) }
        })
        .await;
    let proposal = saved.unwrap();
    // An invalid key fails after the resource and index were written.
    assert!(apply(&pool, "", &proposal).await.is_err());
    assert_eq!(store.snapshot().await?.index, 0);
    let Applied::Committed(first) = apply(&pool, "replay", &proposal).await? else {
        panic!("stale first write")
    };
    let Applied::Committed(second) = apply(&other, "replay", &proposal).await? else {
        panic!("stale replay")
    };
    assert_eq!(first, second);
    assert!(matches!(
        apply(&other, "replay", &proposal).await?,
        Applied::Stale
    ));
    assert_eq!(
        replica
            .create_named(request("replay"), never)
            .await
            .unwrap(),
        first
    );
    for (reader, writer, db) in [(store, pool, file), (replica, other, path)] {
        reader.pool.close().await;
        writer.close().await;
        std::fs::remove_file(db)?;
    }
    Ok(())
}
