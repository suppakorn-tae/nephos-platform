//! Read project workloads within the authorized snapshot.
use super::SqliteSnapshot;

impl SqliteSnapshot {
    pub(super) async fn orb_count(&mut self, project: &str) -> Result<i64, sqlx::Error> {
        sqlx::query_scalar("SELECT count(*) FROM workload WHERE project_id = ? AND kind = 'orb' AND deleted_at IS NULL")
            .bind(project).fetch_one(&mut *self.transaction).await
    }
}
