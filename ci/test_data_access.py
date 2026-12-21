"""Check that direct database and HTTP access stay behind typed interfaces."""
import unittest
from pathlib import Path

from data_access import violation


class DataAccessTest(unittest.TestCase):
    def test_database_boundaries(self):
        for code in ('use sqlx::Row;', 'let q = r#"select *\nfrom account"#;',
                     'let q = "UPDATE project SET name=?";', 'rusqlite::Connection::open(path)'):
            with self.subTest(code=code):
                self.assertTrue(violation(Path("crates/nephos-api/src/lib.rs"), code))
                self.assertTrue(violation(Path("crates/nephos-store/src/store.rs"), code))
                self.assertIsNone(violation(Path("crates/nephos-store/src/sqlite/accounts.rs"), code))
        self.assertTrue(violation(Path("crates/api/query.sql"), ""))
        self.assertIsNone(violation(Path("crates/api/lib.rs"), "snapshot.projects_for(id).await?;"))

    def test_renamed_driver_and_target_dependencies(self):
        for dep in ('sqlx.workspace = true', 'db = { package="rusqlite", version="1" }'):
            manifest = "[target.'cfg(unix)'.dependencies]\n" + dep
            self.assertTrue(violation(Path("crates/api/Cargo.toml"), manifest))
            self.assertIsNone(violation(Path("crates/nephos-store/Cargo.toml"), manifest))

    def test_browser_boundaries(self):
        for code in ('fetch(url)', 'globalThis.fetch.bind(globalThis)', 'new XMLHttpRequest()',
                     'import axios from "axios"', 'const url = "/api/v1/projects"'):
            self.assertTrue(violation(Path("web/app/page.tsx"), code))
            self.assertIsNone(violation(Path("web/data/client.ts"), code))
        self.assertIsNone(violation(Path("web/app/page.tsx"), "api.listProjects()"))
