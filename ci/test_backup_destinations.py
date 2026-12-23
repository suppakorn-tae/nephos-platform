"""Check destination identity, retention and external recovery constraints."""
from contextlib import closing
from pathlib import Path
import sqlite3
import unittest


class BackupDestinations(unittest.TestCase):
    def test_external_revision_is_pinned(self):
        with closing(sqlite3.connect(':memory:')) as db:
            db.executescript((Path(__file__).parents[1] / 'database/schema.sql').read_text())
            target = '00000000-0000-7000-8000-000000000001'
            for revision, external in [(1, 0), (2, 1)]:
                db.execute("""INSERT INTO backup_destination
                    (id,revision,name,kind,source,external,mount_identity)
                    VALUES (?,?,'Lab','nfs4','nas:/lab',?,'volume')""",
                           (target, revision, external))
            policy = """INSERT INTO system_backup_policy
                (singleton,destination_id,revision,recipient) VALUES (1,?,?,'public')"""
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(policy, (target, 1))
            db.execute(policy, (target, 2))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute('DELETE FROM backup_destination WHERE revision=2')
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute('UPDATE system_backup_policy SET keep_last=0')
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("""INSERT INTO system_backup
                    (id,destination_id,revision,recipient,state)
                    VALUES (?,?,2,'public','succeeded')""", (target, target))
