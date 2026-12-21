//! Check current membership and account status in the same view as project reads.
use super::SqliteSnapshot;

impl SqliteSnapshot {
    pub(super) async fn is_member(
        &mut self,
        account: &str,
        project: &str,
    ) -> Result<bool, sqlx::Error> {
        sqlx::query_scalar(
            "SELECT EXISTS(
            SELECT 1 FROM project_member m JOIN account a ON a.id = m.account_id
            WHERE a.id = ? AND m.project_id = ? AND a.disabled_at IS NULL)",
        )
        .bind(account)
        .bind(project)
        .fetch_one(&mut *self.transaction)
        .await
    }
}
