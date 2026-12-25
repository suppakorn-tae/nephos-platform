//! Restore a WAL-backed replica and replay its later proposals in isolation.
use super::{DisposableDirectory, proposal::FakeProposalTransport};
use crate::{
    proposal::{ProposalTransport, replay},
    store::{Project, Snapshot, SqliteStore, Store},
    strata::v1::ProposeRequest,
};
use sqlx::{SqliteConnection, SqlitePool, sqlite::SqliteConnectOptions};
use tonic::Status;

const ACCOUNT: &str = "00000000-0000-4000-8000-000000000001";
const PROJECT: &str = "00000000-0000-4000-8000-000000000002";

fn rename(base: u64, name: &str) -> ProposeRequest {
    ProposeRequest {
        base_applied_index: Some(base),
        leader_term: 7,
        request_id: format!("rename-{base}"),
        changeset: name.as_bytes().to_vec(),
    }
}

async fn apply_rename(
    transaction: &mut SqliteConnection,
    proposal: ProposeRequest,
) -> Result<(), Status> {
    let name = String::from_utf8(proposal.changeset)
        .map_err(|_| Status::invalid_argument("fixture changeset must contain a UTF-8 name"))?;
    sqlx::query("UPDATE project SET name = ? WHERE id = ?")
        .bind(name)
        .bind(PROJECT)
        .execute(transaction)
        .await
        .map_err(|error| Status::internal(error.to_string()))?;
    Ok(())
}

async fn applied(
    store: &SqliteStore,
) -> Result<(i64, i64, Vec<Project>), Box<dyn std::error::Error>> {
    let mut snapshot = store.snapshot().await?;
    let term = sqlx::query_scalar("SELECT raft_term FROM store_applied WHERE id = 1")
        .fetch_one(&mut *snapshot.transaction)
        .await?;
    Ok((
        snapshot.raft_index(),
        term,
        snapshot.projects_for(ACCOUNT).await?,
    ))
}

#[tokio::test]
async fn restore_replays_to_identical_applied_state() -> Result<(), Box<dyn std::error::Error>> {
    let directory = DisposableDirectory::new()?;
    let source_path = directory.0.join("source.sqlite");
    let copy_path = directory.0.join("restored copy.sqlite");
    SqliteStore::migrate_disposable(&source_path).await?;
    let source_writer =
        SqlitePool::connect_with(SqliteConnectOptions::new().filename(&source_path)).await?;
    sqlx::raw_sql(include_str!("fixtures.sql"))
        .execute(&source_writer)
        .await?;
    let source = SqliteStore::open(&source_path).await?;
    let source_transport = FakeProposalTransport::new(&source_writer, |tx, proposal| {
        Box::pin(apply_rename(tx, proposal))
    });
    let before_checkpoint = source.snapshot().await?;
    source_transport.propose(rename(0, "checkpoint")).await?;
    let checkpoint = applied(&source).await?;
    assert_eq!(
        (checkpoint.0, checkpoint.1, checkpoint.2[0].name.as_str()),
        (1, 7, "checkpoint")
    );

    source.restore_disposable(&copy_path).await?;
    let copy = SqliteStore::open(&copy_path).await?;
    assert_eq!(applied(&copy).await?, checkpoint);
    drop(before_checkpoint);
    let copy_writer =
        SqlitePool::connect_with(SqliteConnectOptions::new().filename(&copy_path)).await?;
    let copy_transport = FakeProposalTransport::new(&copy_writer, |tx, proposal| {
        Box::pin(apply_rename(tx, proposal))
    });

    let proposals = [rename(1, "first"), rename(2, "second")];
    for proposal in proposals.clone() {
        source_transport.propose(proposal).await?;
    }
    assert_eq!(applied(&copy).await?, checkpoint);
    replay(&copy_transport, proposals).await?;
    let final_state = applied(&source).await?;
    assert_eq!(
        (final_state.0, final_state.1, final_state.2[0].name.as_str()),
        (3, 7, "second")
    );
    assert_eq!(applied(&copy).await?, final_state);

    copy_transport.propose(rename(3, "copy-only")).await?;
    assert_eq!(applied(&copy).await?.0, 4);
    assert_eq!(applied(&source).await?, final_state);

    source.pool.close().await;
    copy.pool.close().await;
    source_writer.close().await;
    copy_writer.close().await;
    Ok(())
}
