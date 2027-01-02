"""Exercise the offline runner on populated, on-disk Nephos stores."""
from contextlib import closing
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('migrate', ROOT / 'database/migrate.py')
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


def uid(n):
    return f'00000000-0000-7000-9000-{n:012d}'


class HostnameMigration(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'offline copy.sqlite'

    def populate(self, hostname=False):
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.executescript((migration.MIGRATIONS / '000_legacy.sql').read_text())
            if hostname:
                db.executescript((migration.MIGRATIONS / '001_workload_hostname.sql').read_text())
            db.execute("UPDATE store_applied SET raft_index=42, raft_term=3")
            db.execute("""INSERT INTO node(id,name,cpu_threads,ram_mib,disk_device,joined_at)
                          VALUES (?,'forge',8,4096,'disk',0)""", (uid(30),))
            for n in (1, 2):
                db.execute("INSERT INTO project(id,name,created_at) VALUES (?,?,1)", (uid(n), f'p{n}'))
                db.execute("""INSERT INTO vpc(id,project_id,name,cidr,vni,created_at)
                              VALUES (?,?,'default','10.0.0.0/16',?,1)""", (uid(n), uid(n), n))
                db.execute("INSERT INTO subnet VALUES (?,?,?,'10.0.0.0/24','10.0.0.1',1)",
                           (uid(n), uid(n), f'subnet-{n}'))
                columns = 'name,hostname' if hostname else 'name'
                names = "'renamed','api'" if hostname else "'api'"
                db.execute(f"""INSERT INTO workload
                    (id,project_id,{columns},millivcpu,ram_mib,max_millivcpu,max_ram_mib,
                     home_node_id,user_data,generation,created_at,updated_at)
                    VALUES (?,?,{names},1000,512,2000,1024,?,'preserve me',5,2,3)""",
                           (uid(n), uid(n), uid(30)))
                db.execute("INSERT INTO nic VALUES (?,?,?,?,?)",
                           (uid(n), uid(n), uid(n), f'10.0.0.{n+1}', f'52:54:00:00:00:0{n}'))
                db.execute("INSERT INTO workload_label VALUES (?,'env','test')", (uid(n),))
                db.execute("INSERT INTO workload_status VALUES (?,'running',5,NULL,4)", (uid(n),))
            db.execute("INSERT INTO vpc_share VALUES (?,?,NULL,1)", (uid(1), uid(2)))

    def snapshot(self):
        with closing(sqlite3.connect(self.path)) as db:
            return (db.execute('PRAGMA user_version').fetchone(),
                    db.execute('PRAGMA schema_version').fetchone(), list(db.iterdump()))

    def test_backfill_preserves_rows_and_is_repeatable(self):
        self.populate()
        self.assertEqual(migration.upgrade(self.path), 0)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            self.assertEqual(db.execute('PRAGMA user_version').fetchone(), (8,))
            self.assertEqual(db.execute('SELECT raft_index,raft_term FROM store_applied').fetchone(), (42, 3))
            rows = db.execute('SELECT id,name,hostname,generation,user_data FROM workload ORDER BY id')
            self.assertEqual(rows.fetchall(), [(uid(i), 'api', 'api', 5, 'preserve me') for i in (1,2)])
            for table in ('nic', 'workload_label', 'workload_status'):
                self.assertEqual(db.execute(f'SELECT count(*) FROM {table}').fetchone(), (2,))
            db.execute("UPDATE workload SET name='prod' WHERE id=?", (uid(1),))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'hostname'):
                db.execute('UPDATE nic SET subnet_id=? WHERE id=?', (uid(1), uid(2)))
            self.assertEqual(db.execute('SELECT subnet_id FROM nic WHERE id=?', (uid(2),)).fetchone(), (uid(2),))
            db.execute("UPDATE workload SET hostname='other' WHERE id=?", (uid(2),))
            db.execute('UPDATE nic SET subnet_id=? WHERE id=?', (uid(1), uid(2)))
            db.commit()
        before = self.snapshot()
        self.assertEqual(migration.upgrade(self.path), 8)
        self.assertEqual(before, self.snapshot())

    def test_empty_version_seven_matches_fresh_schema(self):
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript((migration.MIGRATIONS / '000_legacy.sql').read_text())
            for step in migration.STEPS[:7]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=7')
        self.assertEqual(migration.upgrade(self.path), 7)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(migration.source_version(db), 8)
            self.assertEqual(db.execute('SELECT count(*) FROM workload').fetchone(), (0,))

    def test_version_seven_preserves_legacy_orb_access(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            for step in migration.STEPS[1:7]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=7')
            db.execute('UPDATE workload SET has_console_password=1 WHERE id=?', (uid(2),))
            db.execute("""INSERT INTO account(id,kind,username,display_name,created_at)
                          VALUES (?,'local','test','Test',1)""", (uid(10),))
            db.execute("""INSERT INTO ssh_key(id,account_id,name,public_key,fingerprint,created_at)
                          VALUES (?,?,'lab','ssh-ed25519 fixture','SHA256:fixture',1)""",
                       (uid(11), uid(10)))
            db.execute('INSERT INTO workload_ssh_key VALUES (?,?)', (uid(2), uid(11)))
            workloads = db.execute('SELECT rowid,* FROM workload ORDER BY rowid').fetchall()
            tables = ('workload_ssh_key', 'nic', 'workload_status', 'workload_label')
            before = {table: db.execute(f'SELECT * FROM {table} ORDER BY 1,2').fetchall()
                      for table in tables}

        self.assertEqual(migration.upgrade(self.path), 7)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone(), (8,))
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
            self.assertEqual(db.execute('SELECT rowid,* FROM workload ORDER BY rowid').fetchall(),
                             [row + (None, None) for row in workloads])
            for table, rows in before.items():
                self.assertEqual(db.execute(f'SELECT * FROM {table} ORDER BY 1,2').fetchall(), rows)

    def test_version_six_keeps_credentials_and_allows_both_orders(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            for step in migration.STEPS[1:6]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=6')
            for n, kind in enumerate(('local', 'sso'), 1):
                db.execute("INSERT INTO account(id,kind,username,display_name,created_at) VALUES (?,?,?,?,1)",
                           (uid(n), kind, kind, kind))
            db.execute("INSERT INTO local_credential VALUES (?, 'local', '$argon2id$test', 1)", (uid(1),))
            db.execute("INSERT INTO sso_identity VALUES (?, 'sso', 'https://id.example', 'two', 2)", (uid(2),))
        self.assertEqual(migration.upgrade(self.path), 6)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            db.execute("INSERT INTO local_credential VALUES (?, 'sso', '$argon2id$added', 3)", (uid(2),))
            db.execute("INSERT INTO sso_identity VALUES (?, 'local', 'https://id.example', 'one', 0, 4)", (uid(1),))
            self.assertEqual(dict(db.execute("SELECT account_id,password_hash FROM v_password_login")),
                             {uid(1): '$argon2id$test', uid(2): '$argon2id$added'})
            self.assertEqual(dict(db.execute("SELECT account_id,subject FROM sso_identity")),
                             {uid(1): 'one', uid(2): 'two'})
            db.execute("DELETE FROM account")
            for table in ('local_credential', 'sso_identity'):
                self.assertEqual(db.execute(f"SELECT count(*) FROM {table}").fetchone(), (0,))

    def test_version_five_retains_manifest_after_source_deletion(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            for step in migration.STEPS[1:5]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=5')
            db.execute("INSERT INTO backup(id,project_id,workload_id,state) VALUES (?,?,?,'succeeded')",
                       (uid(3), uid(1), uid(1)))
        self.assertEqual(migration.upgrade(self.path), 5)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            self.assertEqual(db.execute('SELECT * FROM backup_manifest').fetchall(), [])
            files = [dict(source_volume_id=uid(n), kind=role, path=f'{n}.zst',
                          size_bytes=512, source_size_bytes=4096, sha256=hashlib.sha256(role.encode()).hexdigest())
                     for n, role in [(7, 'root'), (8, 'data')]]
            manifest = dict(format_version=1, cluster_id=uid(4), backup_id=uid(3),
                            workload_id=uid(1), destination_id=uid(5), revision=1, files=files)
            document = json.dumps(manifest)
            pin = (uid(3), uid(4), 1, document, hashlib.sha256(document.encode()).digest(), 123)
            insert = 'INSERT INTO backup_manifest VALUES (?,?,?,?,?,?)'
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'bound backup'):
                db.execute(insert, pin)
            db.execute("""INSERT INTO backup_destination
                (id,revision,name,kind,source,external,mount_identity)
                VALUES (?,1,'Lab','nfs4','nas:/lab',1,'volume')""", (uid(5),))
            db.execute('INSERT INTO backup_binding VALUES (?,NULL,?,?,1)', (uid(6), uid(3), uid(5)))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(insert, (*pin[:4], b'short', 123))
            for invalid in (document.replace(uid(4), uid(5)), '{}', document.replace(uid(3), uid(6))):
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute(insert, (*pin[:3], invalid, *pin[4:]))
            for invalid in (dict(manifest, revision=2), dict(manifest, destination_id=uid(9)),
                            dict(manifest, files=files[::-1]), dict(manifest, files=[files[0], files[1], files[1]]),
                            dict(manifest, files=[files[0], dict(files[1], path='7.zst')]),
                            dict(manifest, files=[dict(files[0], sha256='')])):
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute(insert, (*pin[:3], json.dumps(invalid), *pin[4:]))
            db.execute(insert, pin)
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(insert.replace('INSERT', 'INSERT OR REPLACE'), pin)
            for sql in ('UPDATE backup_manifest SET sha256=zeroblob(32)', 'DELETE FROM backup_manifest',
                        'DELETE FROM backup_binding', 'UPDATE backup_binding SET revision=1'):
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute(sql)
            db.execute('DELETE FROM workload WHERE id=?', (uid(1),))
            self.assertEqual(db.execute('SELECT workload_id FROM backup').fetchone(), (None,))
            self.assertEqual(db.execute('SELECT * FROM backup_manifest').fetchone(), pin)
            db.execute('DELETE FROM backup')
            self.assertEqual(db.execute('SELECT * FROM backup_manifest').fetchall(), [])

    def test_policy_version_survives_disable_and_binding_changes(self):
        self.populate()
        migration.upgrade(self.path)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            def revision():
                return db.execute('SELECT coalesce(max(revision),0) FROM backup_policy_version').fetchone()[0]
            enable = "INSERT INTO backup_schedule(workload_id,mode,every_n,unit,enabled_at) VALUES (?,'interval',1,'day',1)"
            self.assertEqual(revision(), 0)
            db.execute(enable, (uid(1),))
            db.execute("""INSERT INTO backup_destination
                (id,revision,name,kind,source,external,mount_identity)
                VALUES (?,1,'Lab','nfs4','nas:/lab',1,'volume')""", (uid(5),))
            db.execute('INSERT INTO backup_binding VALUES (?,?,NULL,?,1)', (uid(6), uid(1), uid(5)))
            self.assertEqual(revision(), 2)
            db.execute('BEGIN')
            db.execute('UPDATE backup_schedule SET keep_last=5')
            self.assertEqual(revision(), 3)
            db.rollback()
            self.assertEqual(revision(), 2)
            db.execute('DELETE FROM backup_schedule')
            disabled = revision()
            self.assertGreater(disabled, 2)
            db.execute(enable, (uid(1),))
            self.assertGreater(revision(), disabled)
            db.execute('DELETE FROM workload WHERE id=?', (uid(1),))
            self.assertEqual(revision(), 0)
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_version_four_preserves_legacy_backups_without_assuming_a_target(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            for step in migration.STEPS[1:4]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=4')
            db.execute("""INSERT INTO backup_schedule(workload_id,mode,every_n,unit,enabled_at)
                          VALUES (?,'interval',1,'day',1)""", (uid(1),))
            db.execute("""INSERT INTO backup(id,project_id,workload_id,state)
                          VALUES (?,?,?,'succeeded')""", (uid(3), uid(1), uid(1)))
        self.assertEqual(migration.upgrade(self.path), 4)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute('SELECT id FROM backup').fetchall(), [(uid(3),)])
            self.assertEqual(db.execute('SELECT workload_id FROM backup_schedule').fetchall(), [(uid(1),)])
            self.assertEqual(db.execute('SELECT * FROM backup_binding').fetchall(), [])
            self.assertEqual(db.execute('SELECT * FROM system_backup_policy').fetchall(), [])

    def test_version_three_shared_project_names(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            for step in migration.STEPS[1:3]:
                db.executescript((migration.MIGRATIONS / step).read_text())
            db.execute('PRAGMA user_version=3')
            for n in (1, 2):
                db.execute("""INSERT INTO account(id,kind,username,display_name,is_admin,created_at)
                              VALUES (?,'local',?,?,0,1)""", (uid(n), f'user{n}', f'User {n}'))
                db.execute('UPDATE project SET created_by=? WHERE id=?', (uid(n), uid(n)))
                db.execute("INSERT INTO project_member VALUES (?,?,'owner',NULL,1)", (uid(n), uid(n)))
            db.execute("UPDATE project SET name='scratch', description='Shared' WHERE id=?", (uid(1),))
            db.execute("INSERT INTO project_member VALUES (?,?,'member',?,1)", (uid(1), uid(2), uid(1)))

        self.assertEqual(migration.upgrade(self.path), 3)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            create = "INSERT INTO project(id,name,created_by,created_at) VALUES (?,'scratch',?,1)"
            db.execute(create, (uid(3), uid(2)))
            db.execute("INSERT INTO project_member VALUES (?,?,'owner',NULL,1)", (uid(3), uid(2)))
            rows = db.execute("""SELECT p.id, p.description, m.role FROM project p
                                 JOIN project_member m ON m.project_id=p.id
                                 WHERE m.account_id=? AND p.name='scratch' ORDER BY p.id""", (uid(2),))
            self.assertEqual(rows.fetchall(), [(uid(1), 'Shared', 'member'), (uid(3), None, 'owner')])
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'UNIQUE'):
                db.execute(create, (uid(4), uid(2)))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'UNIQUE'):
                db.execute("UPDATE project SET name='scratch' WHERE id=?", (uid(2),))
            db.execute("UPDATE project SET name='p2' WHERE id=?", (uid(1),))

    def test_previous_unversioned_hostname_survives(self):
        self.populate(hostname=True)
        self.assertEqual(migration.upgrade(self.path), 1)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute('SELECT DISTINCT name,hostname FROM workload').fetchall(),
                             [('renamed', 'api')])

    def test_fresh_database_and_missing_path(self):
        command = [sys.executable, str(ROOT / 'database/migrate.py'), str(self.path)]
        result = subprocess.run(command, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.path.exists())
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript((ROOT / 'database/schema.sql').read_text())
        before = self.snapshot()
        subprocess.run(command, check=True, capture_output=True)
        self.assertEqual(before, self.snapshot())

    def test_nic_reassignment_cannot_duplicate_hostname(self):
        self.populate()
        migration.upgrade(self.path)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            db.execute('DELETE FROM nic WHERE id=?', (uid(2),))
            db.execute("""INSERT INTO workload
                        (id,project_id,name,hostname,millivcpu,ram_mib,max_millivcpu,max_ram_mib,
                         home_node_id,created_at,updated_at)
                        VALUES (?,?,'worker','worker',1000,512,2000,1024,?,1,2)""",
                       (uid(3), uid(2), uid(30)))
            db.execute("INSERT INTO nic VALUES (?,?,?,'10.0.0.5','52:54:00:00:00:03')",
                       (uid(3), uid(3), uid(1)))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'hostname'):
                db.execute('UPDATE nic SET workload_id=? WHERE id=?', (uid(2), uid(3)))

    def test_preexisting_conflict_rolls_back_rebuild(self):
        self.populate()
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.execute('UPDATE nic SET subnet_id=? WHERE id=?', (uid(1), uid(2)))
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, 'Duplicate hostname api'):
            migration.upgrade(self.path)
        self.assertEqual(before, self.snapshot())

    def test_unknown_schema_refused_without_erasing_extensions(self):
        self.populate()
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('CREATE INDEX sqliteCustom ON workload(generation)')
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, 'Unrecognized'):
            migration.upgrade(self.path)
        self.assertEqual(before, self.snapshot())

    def version_two(self):
        self.populate(hostname=True)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.executescript((migration.MIGRATIONS / '002_vpc_hostname_guards.sql').read_text())
            db.execute('PRAGMA user_version=2')
            db.execute("UPDATE workload SET hostname='other',name='other' WHERE id=?", (uid(2),))
            db.execute("INSERT INTO security_group(id,vpc_id,name,created_at) VALUES(?,?,'web',1)",
                       (uid(3), uid(2)))
            db.execute('INSERT INTO nic_security_group VALUES(?,?)', (uid(2), uid(3)))

    def test_version_two_enforces_access_and_group_moves(self):
        self.version_two()
        self.assertEqual(migration.upgrade(self.path), 2)
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.execute('PRAGMA foreign_keys=ON')
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'another VPC'):
                db.execute('UPDATE nic SET subnet_id=? WHERE id=?', (uid(1), uid(2)))
            db.execute('DELETE FROM nic WHERE id=?', (uid(1),))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'shared'):
                db.execute('UPDATE nic SET workload_id=? WHERE id=?', (uid(1), uid(2)))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'access'):
                db.execute('UPDATE workload SET project_id=? WHERE id=?', (uid(1), uid(2)))
            db.execute('INSERT INTO vpc_share VALUES(?,?,NULL,1)', (uid(2), uid(1)))
            db.execute('UPDATE nic SET workload_id=? WHERE id=?', (uid(1), uid(2)))
            with self.assertRaisesRegex(sqlite3.IntegrityError, 'in use'):
                db.execute('DELETE FROM vpc_share WHERE vpc_id=?', (uid(2),))
        self.assertEqual(migration.upgrade(self.path), 8)

    def test_version_two_bad_attachments_rollback(self):
        for reason, sql in [
            ('foreign security group', 'UPDATE nic SET subnet_id=? WHERE id=?'),
            ('lacks VPC access', 'UPDATE workload SET project_id=? WHERE id=?'),
        ]:
            with self.subTest(reason=reason):
                self.path = self.path.with_name(reason + '.db')
                self.version_two()
                with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
                    db.execute(sql, (uid(1), uid(2)))
                before = self.snapshot()
                with self.assertRaisesRegex(ValueError, reason):
                    migration.upgrade(self.path)
                self.assertEqual(before, self.snapshot())

    def test_reject_mislabeled_version(self):
        self.version_two()
        with closing(sqlite3.connect(self.path, isolation_level=None)) as db:
            db.execute('PRAGMA user_version=1')
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, 'Unrecognized'):
            migration.upgrade(self.path)
        self.assertEqual(before, self.snapshot())
