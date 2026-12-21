//! Read project networking within the authorized snapshot.
use super::SqliteSnapshot;

impl SqliteSnapshot {
    pub(super) async fn vpc_count(&mut self, project: &str) -> Result<i64, sqlx::Error> {
        sqlx::query_scalar("SELECT count(*) FROM vpc WHERE project_id = ?")
            .bind(project)
            .fetch_one(&mut *self.transaction)
            .await
    }
}
