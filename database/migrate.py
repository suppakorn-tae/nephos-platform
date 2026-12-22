"""Upgrade an offline Nephos SQLite copy. Never run against a live Raft replica."""
import argparse
from contextlib import closing
from pathlib import Path
import sqlite3

HERE = Path(__file__).resolve().parent
MIGRATIONS = HERE / 'migrations'
STEPS = ('001_workload_hostname.sql', '002_vpc_hostname_guards.sql')


def objects(db):
    return set(db.execute("""
        SELECT type, name, sql FROM sqlite_schema
        WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*'
    """))


def source_version(db):
    """Recognize both historical user_version=0 layouts before any destructive DDL."""
    version = db.execute('PRAGMA user_version').fetchone()[0]
    if not 0 <= version <= len(STEPS):
        raise ValueError(f'Unsupported Nephos schema version {version}')
    actual = objects(db)
    with closing(sqlite3.connect(':memory:')) as reference:
        if version == len(STEPS):
            reference.executescript((HERE / 'schema.sql').read_text())
            if actual == objects(reference):
                return version
        else:
            reference.executescript((MIGRATIONS / '000_legacy.sql').read_text())
            if version == 0 and actual == objects(reference):
                return 0
            reference.executescript((MIGRATIONS / STEPS[0]).read_text())
            if actual == objects(reference):
                return 1
    raise ValueError('Unrecognized Nephos schema. No changes made.')


def check_data(db):
    if db.execute('PRAGMA foreign_key_check').fetchone():
        raise ValueError('Foreign key violation')
    duplicate = db.execute("""
        SELECT s.vpc_id, w.hostname FROM nic n
        JOIN subnet s ON s.id = n.subnet_id JOIN workload w ON w.id = n.workload_id
        GROUP BY s.vpc_id, w.hostname HAVING count(*) > 1 LIMIT 1
    """).fetchone()
    if duplicate:
        raise ValueError(f'Duplicate hostname {duplicate[1]} in VPC {duplicate[0]}')
    if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise ValueError('SQLite integrity check failed')


def upgrade(path):
    # A dedicated connection keeps foreign_keys=OFF local to the rebuild.
    # Never create a blank database when the operator mistypes the path.
    uri = Path(path).resolve().as_uri() + '?mode=rw'
    with closing(sqlite3.connect(uri, uri=True, isolation_level=None)) as db:
        db.execute('PRAGMA foreign_keys = OFF')
        with db:
            db.execute('BEGIN IMMEDIATE')
            version = source_version(db)
            for filename in STEPS[version:]:
                # executescript would implicitly commit the open transaction.
                statement = ''
                for line in (MIGRATIONS / filename).read_text().splitlines(True):
                    statement += line
                    if sqlite3.complete_statement(statement):
                        db.execute(statement)
                        statement = ''
                if statement.strip():
                    raise ValueError(f'Incomplete SQL in {filename}')
            check_data(db)
            if version != len(STEPS):
                db.execute(f'PRAGMA user_version = {len(STEPS)}')
                source_version(db)  # Check parity with a clean install before commit.
    return version


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    args = parser.parse_args()
    try:
        old = upgrade(args.database)
    except (sqlite3.Error, ValueError) as error:
        parser.exit(1, f'Upgrade failed: {error}\n')
    print(f'Nephos schema {old} -> {len(STEPS)}. Integrity and VPC hostname checks passed.')
