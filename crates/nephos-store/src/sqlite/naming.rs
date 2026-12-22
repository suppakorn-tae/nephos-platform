//! Resolve names on a pinned snapshot. The version check at apply makes the
//! occupied-name read and the corresponding create one optimistic transaction.
use super::{SqliteSnapshot, SqliteStore};
use crate::{naming::*, store::Store};
use std::{collections::HashSet, future::Future};

impl SqliteStore {
    /// Run on the leader after authorization and input validation. The transport
    /// must check expected_index, revalidate access and commit the resource,
    /// idempotency response and applied index together. A transport error
    /// (including an ambiguous timeout) is never retried here.
    pub async fn create_named<E, F: Future<Output = Result<Applied, E>>>(
        &self,
        request: CreateRequest<'_>,
        mut propose: impl FnMut(Proposal) -> F,
    ) -> Result<Response, CreateError<E>> {
        let mut previous: Option<ResourceIdentity> = None;
        for _ in 0..16 {
            let mut snapshot = self.snapshot().await.map_err(CreateError::Store)?;
            if let Some((hash, status, body)) = snapshot
                .cached(request)
                .await
                .map_err(|e| CreateError::Store(e.into()))?
            {
                return if hash == request.request_sha256 {
                    Ok(Response { status, body })
                } else {
                    Err(CreateError::KeyConflict)
                };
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
            let proposal = Proposal {
                expected_index: snapshot.index,
                identity: identity.clone(),
            };
            drop(snapshot);
            match propose(proposal).await.map_err(CreateError::Transport)? {
                Applied::Committed(response) => return Ok(response),
                Applied::Stale => continue,
            }
        }
        Err(CreateError::Contention)
    }
}

impl SqliteSnapshot {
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
