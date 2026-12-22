//! Resolve names on a pinned snapshot. The version check at apply makes the
//! occupied-name read and the corresponding create one optimistic transaction.
use super::{SqliteSnapshot, SqliteStore};
use crate::{
    naming::*,
    store::Store,
    strata::v1::{ProposeRequest, ProposeResponse, store_service_client::StoreServiceClient},
};
use std::{collections::HashSet, future::Future};
use tonic::{
    Code, Status,
    codegen::{Body, Bytes, StdError},
};

impl SqliteStore {
    /// Resolve on the leader and submit only through Strata's fenced StoreService.
    /// Capture must revalidate access on a private copy and include the response
    /// in the same changeset. A capture callback cannot acknowledge a commit.
    pub async fn create_named<T, E, F>(
        &self,
        request: CreateRequest<'_>,
        leader_term: u64,
        client: &StoreServiceClient<T>,
        capture: impl FnMut(Proposal) -> F,
    ) -> Result<Response, CreateError<E>>
    where
        F: Future<Output = Result<Capture, E>>,
        T: tonic::client::GrpcService<tonic::body::Body> + Clone,
        T::Error: Into<StdError>,
        T::ResponseBody: Body<Data = Bytes> + Send + 'static,
        <T::ResponseBody as Body>::Error: Into<StdError> + Send,
    {
        self.create_with(request, leader_term, capture, |wire| {
            let mut client = client.clone();
            async move {
                let mut rpc = tonic::Request::new(wire);
                rpc.set_timeout(std::time::Duration::from_secs(5));
                client.propose(rpc).await.map(tonic::Response::into_inner)
            }
        })
        .await
    }

    pub(super) async fn create_with<E, F, S>(
        &self,
        request: CreateRequest<'_>,
        leader_term: u64,
        mut capture: impl FnMut(Proposal) -> F,
        mut submit: impl FnMut(ProposeRequest) -> S,
    ) -> Result<Response, CreateError<E>>
    where
        F: Future<Output = Result<Capture, E>>,
        S: Future<Output = Result<ProposeResponse, Status>>,
    {
        let mut previous: Option<ResourceIdentity> = None;
        for _ in 0..16 {
            let mut snapshot = self.snapshot().await.map_err(CreateError::Store)?;
            if let Some(response) = snapshot.response(request).await? {
                return Ok(response);
            }
            let (kind, names) = snapshot
                .occupied(request.scope)
                .await
                .map_err(|e| CreateError::Store(e.into()))?;
            if request.name.is_some_and(|name| names.contains(name)) {
                return Err(CreateError::NameConflict);
            }
            let identity = match &mut previous {
                Some(identity) => {
                    if request.name.is_none() {
                        identity.resolve_generated(kind, |n| names.contains(n));
                    }
                    identity
                }
                None => previous.insert(
                    ResourceIdentity::at_millis(
                        request.now_ms,
                        kind,
                        request.name.map(str::to_owned),
                        |n| names.contains(n),
                    )
                    .ok_or(CreateError::InvalidTimestamp)?,
                ),
            };
            let index = snapshot.index;
            drop(snapshot);
            let proposal = Proposal {
                expected_index: index,
                identity: identity.clone(),
            };
            let Capture::Ready {
                base_index,
                changeset,
            } = capture(proposal).await.map_err(CreateError::Capture)?
            else {
                continue;
            };
            if base_index != index {
                continue;
            }
            if changeset.is_empty() {
                return Err(CreateError::EmptyChangeset);
            }
            let base = u64::try_from(index).map_err(|_| CreateError::UnverifiedCommit)?;
            let wire = ProposeRequest {
                leader_term,
                changeset,
                request_id: identity.id.to_string(),
                base_applied_index: Some(base),
            };
            // Only ABORTED guarantees that the base lost the compare-and-append.
            // In particular, never resubmit on a timeout or leader fencing.
            let receipt = match submit(wire).await {
                Err(status) if status.code() == Code::Aborted => continue,
                Err(status) => return Err(CreateError::Transport(status)),
                Ok(receipt) => receipt,
            };
            if receipt.term != leader_term || receipt.log_index <= base {
                return Err(CreateError::UnverifiedCommit);
            }
            let mut applied = self.snapshot().await.map_err(CreateError::Store)?;
            if applied.index < 0 || (applied.index as u64) < receipt.log_index {
                return Err(CreateError::UnverifiedCommit);
            }
            return applied
                .response(request)
                .await?
                .ok_or(CreateError::UnverifiedCommit);
        }
        Err(CreateError::Contention)
    }
}

impl SqliteSnapshot {
    async fn response<E>(
        &mut self,
        request: CreateRequest<'_>,
    ) -> Result<Option<Response>, CreateError<E>> {
        match self
            .cached(request)
            .await
            .map_err(|e| CreateError::Store(e.into()))?
        {
            Some((hash, status, body)) if hash == request.request_sha256 => {
                Ok(Some(Response { status, body }))
            }
            Some(_) => Err(CreateError::KeyConflict),
            None => Ok(None),
        }
    }

    async fn cached(
        &mut self,
        request: CreateRequest<'_>,
    ) -> Result<Option<(Vec<u8>, i64, Vec<u8>)>, sqlx::Error> {
        sqlx::query_as(
            "SELECT request_sha256, status, response FROM idempotency_key
                        WHERE account_id=? AND key=? AND expires_at>?",
        )
        .bind(request.account)
        .bind(request.key)
        .bind(request.now_ms)
        .fetch_optional(&mut *self.transaction)
        .await
    }

    async fn occupied(
        &mut self,
        scope: Scope<'_>,
    ) -> Result<(ResourceKind, HashSet<String>), sqlx::Error> {
        use Scope::*;
        let (kind, query) = match scope {
            Orb { project, vpc } | Spark { project, vpc } | Cube { project, vpc } => {
                let kind = match scope {
                    Orb { .. } => ResourceKind::Orb,
                    Spark { .. } => ResourceKind::Spark,
                    _ => ResourceKind::Cube,
                };
                (
                    kind,
                    sqlx::query_scalar(
                        "SELECT name FROM workload WHERE project_id=?
                    UNION ALL SELECT w.hostname FROM workload w JOIN nic n ON n.workload_id=w.id
                    JOIN subnet s ON s.id=n.subnet_id WHERE s.vpc_id=?",
                    )
                    .bind(project)
                    .bind(vpc),
                )
            }
            Vpc { project } => (
                ResourceKind::Vpc,
                sqlx::query_scalar("SELECT name FROM vpc WHERE project_id=?").bind(project),
            ),
            Subnet { vpc } => (
                ResourceKind::Subnet,
                sqlx::query_scalar("SELECT name FROM subnet WHERE vpc_id=?").bind(vpc),
            ),
            SecurityGroup { vpc } => (
                ResourceKind::SecurityGroup,
                sqlx::query_scalar("SELECT name FROM security_group WHERE vpc_id=?").bind(vpc),
            ),
        };
        Ok((
            kind,
            query
                .fetch_all(&mut *self.transaction)
                .await?
                .into_iter()
                .collect(),
        ))
    }
}
