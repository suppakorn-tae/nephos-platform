//! Lists memberships for enabled accounts in creation order.
use super::SqliteSnapshot;
use crate::snapshot::Project;
use sqlx::{Row, Sqlite};

impl SqliteSnapshot {
    pub(super) async fn list_projects(
        &mut self,
        account_id: &str,
    ) -> Result<Vec<Project>, sqlx::Error> {
        sqlx::query::<Sqlite>(
            "SELECT p.id, p.name, p.description, p.created_at, m.role, c.id, c.display_name
             FROM project_member m
             JOIN account a ON a.id = m.account_id AND a.disabled_at IS NULL
             JOIN project p ON p.id = m.project_id
             LEFT JOIN account c ON c.id = p.created_by
             WHERE m.account_id = ?
             ORDER BY p.created_at DESC, p.id",
        )
        .bind(account_id)
        .try_map(|row| {
            let creator_id: Option<String> = row.try_get(5)?;
            Ok(Project {
                id: row.try_get(0)?,
                name: row.try_get(1)?,
                description: row.try_get(2)?,
                created_at_ms: row.try_get(3)?,
                role: row.try_get(4)?,
                creator: creator_id.zip(row.try_get(6)?),
            })
        })
        .fetch_all(&mut *self.transaction)
        .await
    }
}
