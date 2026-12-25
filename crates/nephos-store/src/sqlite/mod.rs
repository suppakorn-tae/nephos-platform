//! SQLite read adapter. Connections and transactions stay private to this module.
mod accounts;
mod audit;
mod migration;
mod naming;
mod networking;
mod projects;
mod restore;
mod storage;
#[cfg(test)]
mod tests;
mod transaction;
mod workloads;

use crate::{
    error::StoreError,
    snapshot::{Project, ProjectSummary, Snapshot},
};
use sqlx::{Sqlite, SqlitePool, Transaction, sqlite::SqliteConnectOptions};
use std::path::Path;

pub struct SqliteStore {
    pool: SqlitePool,
}

impl SqliteStore {
    /// Open an existing replica. Only the Raft apply path may change it.
    pub async fn open(path: impl AsRef<Path>) -> Result<Self, StoreError> {
        let options = SqliteConnectOptions::new().filename(path).read_only(true);
        Ok(Self {
            pool: SqlitePool::connect_with(options).await?,
        })
    }
}

impl From<sqlx::Error> for StoreError {
    fn from(error: sqlx::Error) -> Self {
        Self(Box::new(error))
    }
}

pub struct SqliteSnapshot {
    transaction: Transaction<'static, Sqlite>,
    index: i64,
}

impl Snapshot for SqliteSnapshot {
    type Error = StoreError;
    fn raft_index(&self) -> i64 {
        self.index
    }

    async fn projects_for(&mut self, account_id: &str) -> Result<Vec<Project>, StoreError> {
        Ok(self.list_projects(account_id).await?)
    }

    async fn project_summary(
        &mut self,
        account_id: &str,
        project_id: &str,
    ) -> Result<Option<ProjectSummary>, StoreError> {
        if !self.is_member(account_id, project_id).await? {
            return Ok(None);
        }
        Ok(Some(ProjectSummary {
            orbs: self.orb_count(project_id).await?,
            volumes: self.volume_count(project_id).await?,
            vpcs: self.vpc_count(project_id).await?,
            last_activity_ms: self.last_activity(project_id).await?,
        }))
    }
}
