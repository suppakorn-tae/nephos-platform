//! Read project audit within the authorized snapshot.
use super::SqliteSnapshot;

impl SqliteSnapshot {
    pub(super) async fn last_activity(
        &mut self,
        project: &str,
    ) -> Result<Option<i64>, sqlx::Error> {
        sqlx::query_scalar("SELECT max(at) FROM audit_event WHERE project_id = ?")
            .bind(project)
            .fetch_one(&mut *self.transaction)
            .await
    }
}
