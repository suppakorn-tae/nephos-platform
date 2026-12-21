//! Typed reads at a single applied Raft index.
use std::future::Future;

#[derive(Debug, PartialEq, Eq)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub created_at_ms: i64,
    pub role: String,
    pub creator: Option<(String, String)>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ProjectSummary {
    pub orbs: i64,
    pub volumes: i64,
    pub vpcs: i64,
    pub last_activity_ms: Option<i64>,
}

pub trait Snapshot {
    type Error;
    fn raft_index(&self) -> i64;

    fn projects_for(
        &mut self,
        account_id: &str,
    ) -> impl Future<Output = Result<Vec<Project>, Self::Error>> + Send;

    /// Returns None for both missing and inaccessible projects.
    fn project_summary(
        &mut self,
        account_id: &str,
        project_id: &str,
    ) -> impl Future<Output = Result<Option<ProjectSummary>, Self::Error>> + Send;
}
