//! Force competing requests to read the same index before either can write.
use super::proposal::FakeProposalTransport;
use super::*;
use crate::{
    naming::*,
    proposal::ProposalTransport,
    strata::v1::{ProposeRequest, ProposeResponse},
};
use sqlx::SqliteConnection;
use tokio::sync::Barrier;
use tonic::{Code, Status};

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

// Only this test double treats the name bytes as a changeset. The real
// StoreService takes sqlite3session bytes captured by the resource writer.
async fn capture(p: Proposal) -> Result<Capture, ()> {
    Ok(Capture::Ready {
        base_index: p.expected_index,
        changeset: p.identity.name.into_bytes(),
    })
}

async fn apply(
    pool: &SqlitePool,
    key: &str,
    wire: ProposeRequest,
) -> Result<ProposeResponse, Status> {
    let key = key.to_owned();
    FakeProposalTransport::new(pool, move |transaction, proposal| {
        let key = key.clone();
        Box::pin(async move { apply_fixture(transaction, &key, proposal).await })
    })
    .propose(wire)
    .await
}

async fn apply_fixture(
    transaction: &mut SqliteConnection,
    key: &str,
    wire: ProposeRequest,
) -> Result<(), Status> {
    let id = wire.request_id;
    let name = String::from_utf8(wire.changeset)
        .map_err(|_| Status::invalid_argument("fixture changeset must contain a UTF-8 name"))?;
    sqlx::query("INSERT INTO security_group(id,vpc_id,name,created_at) VALUES(?,?,?,?)")
        .bind(&id)
        .bind(PROJECT)
        .bind(&name)
        .bind(NOW)
        .execute(&mut *transaction)
        .await
        .map_err(|_| Status::invalid_argument("security group rejected"))?;
    let body = format!("{id} {name}").into_bytes();
    sqlx::query("INSERT INTO idempotency_key VALUES(?,?,?,201,?,?,?)")
        .bind(request(key).account)
        .bind(key)
        .bind(&[1u8; 32][..])
        .bind(&body)
        .bind(NOW)
        .bind(NOW + 60000)
        .execute(&mut *transaction)
        .await
        .map_err(|_| Status::invalid_argument("key rejected"))?;
    Ok(())
}

async fn compete(store: &SqliteStore, pool: &SqlitePool, barrier: &Barrier, key: &str) -> Response {
    let mut id = None;
    store
        .create_with(request(key), 7, capture, |wire| {
            let first = id.is_none();
            assert_eq!(
                *id.get_or_insert_with(|| wire.request_id.clone()),
                wire.request_id
            );
            async move {
                if first {
                    barrier.wait().await;
                }
                apply(pool, key, wire).await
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
async fn concurrent_stale_proposal_fails() -> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    let first = store.snapshot().await?;
    let second = store.snapshot().await?;
    assert_eq!(first.raft_index(), 0);
    assert_eq!(second.raft_index(), first.raft_index());
    let proposal = |snapshot: &SqliteSnapshot, id: &str, name: &str| ProposeRequest {
        leader_term: 7,
        request_id: id.to_owned(),
        base_applied_index: Some(snapshot.raft_index().try_into().unwrap()),
        changeset: name.as_bytes().to_vec(),
    };
    let winner = proposal(&first, PROJECT, "winner");
    let stale = proposal(&second, OTHER, "stale");
    assert_eq!(apply(&pool, "winner", winner).await?.log_index, 1);

    let error = apply(&pool, "next", stale).await.unwrap_err();
    assert_eq!(error.code(), Code::Aborted);
    assert_eq!(
        error.message(),
        "proposal expected revision 0, current revision is 1"
    );
    assert_eq!(second.raft_index(), 0);

    let fresh = store.snapshot().await?;
    assert_eq!(fresh.raft_index(), 1);
    let next = proposal(&fresh, OTHER, "next");
    let mut malformed = next.clone();
    malformed.changeset = vec![0xff];
    assert_eq!(
        apply(&pool, "next", malformed).await.unwrap_err().code(),
        Code::InvalidArgument
    );
    assert_eq!(store.snapshot().await?.raft_index(), 1);
    assert_eq!(apply(&pool, "next", next).await?.log_index, 2);
    assert_eq!(store.snapshot().await?.raft_index(), 2);
    let names: Vec<String> = sqlx::query_scalar("SELECT name FROM security_group ORDER BY name")
        .fetch_all(&pool)
        .await?;
    assert_eq!(names, ["next", "winner"]);

    drop((first, second, fresh));
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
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
        let cached = store.create_with(retry, 7, capture, never).await.unwrap();
        assert_eq!(cached, expected);
        retry.request_sha256 = &[2; 32];
        assert!(matches!(
            store.create_with(retry, 7, capture, never).await,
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

async fn never(_: ProposeRequest) -> Result<ProposeResponse, Status> {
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
            store.create_with(req, 7, capture, never).await,
            Err(CreateError::NameConflict)
        ));
    }
    req.scope = Scope::SecurityGroup { vpc: PROJECT };
    for code in [
        Code::DeadlineExceeded,
        Code::FailedPrecondition,
        Code::Unavailable,
    ] {
        let mut calls = 0;
        let result = store
            .create_with(req, 7, capture, |wire| {
                calls += 1;
                assert_eq!(wire.changeset, b"sub");
                async move { Err(Status::new(code, "ambiguous or fenced")) }
            })
            .await;
        assert!(matches!(result,Err(CreateError::Transport(status)) if status.code()==code));
        assert_eq!(calls, 1);
    }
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
    let result = store
        .create_with(request("replay"), 7, capture, |wire| {
            saved = Some(wire.clone());
            apply(&pool, "", wire)
        })
        .await;
    assert!(
        matches!(result,Err(CreateError::Transport(status)) if status.code()==Code::InvalidArgument)
    );
    let wire = saved.unwrap();
    assert_eq!(store.snapshot().await?.index, 0);
    apply(&pool, "replay", wire.clone()).await.unwrap();
    apply(&other, "replay", wire.clone()).await.unwrap();
    assert_eq!(
        apply(&other, "replay", wire).await.unwrap_err().code(),
        Code::Aborted
    );
    let first = store
        .create_with(request("replay"), 7, capture, never)
        .await
        .unwrap();
    assert_eq!(
        replica
            .create_with(request("replay"), 7, capture, never)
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

#[tokio::test]
async fn verify_receipts_and_recover_after_ambiguous_commit()
-> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    let req = request("lost");
    let invalid = store
        .create_with(
            req,
            7,
            |_| async {
                Ok::<_, ()>(Capture::Ready {
                    base_index: 0,
                    changeset: vec![],
                })
            },
            never,
        )
        .await;
    assert!(matches!(invalid, Err(CreateError::EmptyChangeset)));
    let stale = store
        .create_with(
            req,
            7,
            |_| async {
                Ok::<_, ()>(Capture::Ready {
                    base_index: 9,
                    changeset: vec![1],
                })
            },
            never,
        )
        .await;
    assert!(matches!(stale, Err(CreateError::Contention)));
    for (term, log_index) in [(7, 0), (6, 1), (7, 1)] {
        let unconfirmed = store
            .create_with(req, 7, capture, |_| async move {
                Ok(ProposeResponse { term, log_index })
            })
            .await;
        assert!(matches!(unconfirmed, Err(CreateError::UnverifiedCommit)));
    }
    let writer = &pool;
    let lost = store
        .create_with(req, 7, capture, |wire| async move {
            apply(writer, "lost", wire).await?;
            Err(Status::deadline_exceeded("response lost"))
        })
        .await;
    assert!(matches!(lost, Err(CreateError::Transport(_))));
    let recovered = store.create_with(req, 7, capture, never).await.unwrap();
    assert_eq!(recovered.status, 201);
    assert_eq!(store.snapshot().await?.index, 1);
    let missing = store
        .create_with(request("missing"), 7, capture, |wire| {
            apply(&pool, "another", wire)
        })
        .await;
    assert!(matches!(missing, Err(CreateError::UnverifiedCommit)));
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
}

// Exercise tonic framing and the pinned StoreService route without opening
// a listener. The server deliberately rejects the first base as stale.
mod rpc {
    use super::*;
    use crate::strata::v1::store_service_client::StoreServiceClient;
    use std::{
        convert::Infallible,
        sync::{Arc, Mutex},
    };
    use tonic::{
        body::Body,
        codegen::{BoxFuture, Context, Poll, Service, http},
    };

    #[derive(Clone)]
    struct Endpoint {
        pool: SqlitePool,
        ids: Arc<Mutex<Vec<String>>>,
    }

    impl Service<http::Request<Body>> for Endpoint {
        type Response = http::Response<Body>;
        type Error = Infallible;
        type Future = BoxFuture<Self::Response, Self::Error>;

        fn poll_ready(&mut self, _: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
            Poll::Ready(Ok(()))
        }

        fn call(&mut self, request: http::Request<Body>) -> Self::Future {
            assert_eq!(request.uri().path(), "/strata.v1.StoreService/Propose");
            assert!(request.headers().contains_key("grpc-timeout"));
            let service = self.clone();
            Box::pin(async move {
                let codec = tonic_prost::ProstCodec::default();
                Ok(tonic::server::Grpc::new(codec)
                    .unary(service, request)
                    .await)
            })
        }
    }

    impl tonic::server::UnaryService<ProposeRequest> for Endpoint {
        type Response = ProposeResponse;
        type Future = BoxFuture<tonic::Response<ProposeResponse>, Status>;
        fn call(&mut self, request: tonic::Request<ProposeRequest>) -> Self::Future {
            let wire = request.into_inner();
            let pool = self.pool.clone();
            let mut ids = self.ids.lock().unwrap();
            ids.push(wire.request_id.clone());
            let first = ids.len() == 1;
            Box::pin(async move {
                if first {
                    assert_eq!(wire.base_applied_index, Some(0));
                    assert_eq!(wire.changeset, b"sg-20260731-1950");
                    let mut other = wire;
                    other.request_id = OTHER.to_string();
                    apply(&pool, "competing", other).await?;
                    return Err(Status::aborted("base changed"));
                }
                assert_eq!(wire.base_applied_index, Some(1));
                assert_eq!(wire.changeset, b"sg-20260731-1950-1");
                apply(&pool, "rpc", wire).await.map(tonic::Response::new)
            })
        }
    }

    #[tokio::test]
    async fn pinned_rpc_rebuilds_on_conflict_and_reads_the_applied_result()
    -> Result<(), Box<dyn std::error::Error>> {
        let (store, pool, file) = fixture().await?;
        let ids = Arc::new(Mutex::new(Vec::new()));
        let client = StoreServiceClient::new(Endpoint {
            pool: pool.clone(),
            ids: ids.clone(),
        });
        let response = store
            .create_named(request("rpc"), 7, &client, capture)
            .await
            .unwrap();
        let calls = ids.lock().unwrap().clone();
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[0], calls[1]);
        assert_eq!(
            response.body,
            format!("{} sg-20260731-1950-1", calls[0]).as_bytes()
        );
        assert_eq!(
            store
                .create_named(request("rpc"), 7, &client, capture)
                .await
                .unwrap(),
            response
        );
        assert_eq!(ids.lock().unwrap().len(), 2);
        store.pool.close().await;
        pool.close().await;
        std::fs::remove_file(file)?;
        Ok(())
    }
}

#[tokio::test]
async fn large_scope_reuses_first_gap_and_preserves_explicit_names()
-> Result<(), Box<dyn std::error::Error>> {
    let (store, pool, file) = fixture().await?;
    sqlx::query(
        "WITH RECURSIVE seq(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM seq WHERE i<10000)
        INSERT INTO security_group(id,vpc_id,name,created_at)
        SELECT printf('%036d', i), ?, CASE WHEN i=0 THEN 'sg-20260731-1950'
        WHEN i<5 THEN 'sg-20260731-1950-'||i ELSE 'unrelated-'||i END, 1 FROM seq WHERE i<>2",
    )
    .bind(PROJECT)
    .execute(&pool)
    .await?;
    let response = store
        .create_with(request("gap"), 7, capture, |wire| apply(&pool, "gap", wire))
        .await
        .unwrap();
    assert!(response.body.ends_with(b" sg-20260731-1950-2"));
    let mut explicit = request("duplicate");
    explicit.name = Some("unrelated-9999");
    assert!(matches!(
        store.create_with(explicit, 7, capture, never).await,
        Err(CreateError::NameConflict)
    ));
    store.pool.close().await;
    pool.close().await;
    std::fs::remove_file(file)?;
    Ok(())
}
