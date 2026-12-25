//! Model compare-and-apply on disposable replicas with an injected fixture writer.
use crate::{
    proposal::ProposalTransport,
    strata::v1::{ProposeRequest, ProposeResponse},
};
use sqlx::{SqliteConnection, SqlitePool};
use std::{future::Future, pin::Pin};
use tonic::Status;

type ApplyFuture<'a> = Pin<Box<dyn Future<Output = Result<(), Status>> + Send + 'a>>;

pub(super) struct FakeProposalTransport<'a, F> {
    writer: &'a SqlitePool,
    apply: F,
}

impl<'a, F> FakeProposalTransport<'a, F>
where
    F: for<'tx> Fn(&'tx mut SqliteConnection, ProposeRequest) -> ApplyFuture<'tx> + Sync,
{
    pub(super) fn new(writer: &'a SqlitePool, apply: F) -> Self {
        Self { writer, apply }
    }
}

impl<F> ProposalTransport for FakeProposalTransport<'_, F>
where
    F: for<'tx> Fn(&'tx mut SqliteConnection, ProposeRequest) -> ApplyFuture<'tx> + Sync,
{
    async fn propose(&self, request: ProposeRequest) -> Result<ProposeResponse, Status> {
        let expected = request
            .base_applied_index
            .and_then(|index| i64::try_from(index).ok())
            .ok_or_else(|| Status::invalid_argument("proposal requires a valid base revision"))?;
        if request.request_id.is_empty() || request.changeset.is_empty() {
            return Err(Status::invalid_argument(
                "proposal requires a request ID and changeset",
            ));
        }
        let term = i64::try_from(request.leader_term)
            .map_err(|_| Status::invalid_argument("proposal term is out of range"))?;

        // Reserve the writer before reading the revision so independent transports
        // on the same replica cannot both accept the same base.
        let mut transaction = self
            .writer
            .begin_with("BEGIN IMMEDIATE")
            .await
            .map_err(store_error)?;
        let current: i64 = sqlx::query_scalar("SELECT raft_index FROM store_applied WHERE id=1")
            .fetch_one(&mut *transaction)
            .await
            .map_err(store_error)?;
        if expected != current {
            return Err(Status::aborted(format!(
                "proposal expected revision {expected}, current revision is {current}"
            )));
        }
        let next = current
            .checked_add(1)
            .ok_or_else(|| Status::out_of_range("store revision cannot advance"))?;
        (self.apply)(&mut transaction, request).await?;
        sqlx::query("UPDATE store_applied SET raft_index=?, raft_term=? WHERE id=1")
            .bind(next)
            .bind(term)
            .execute(&mut *transaction)
            .await
            .map_err(store_error)?;
        transaction.commit().await.map_err(store_error)?;
        Ok(ProposeResponse {
            log_index: next as u64,
            term: term as u64,
        })
    }
}

fn store_error(error: sqlx::Error) -> Status {
    Status::internal(error.to_string())
}
