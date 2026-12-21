"""Reject database access outside the SQLite adapter and HTTP outside web/data."""
from pathlib import Path
import re
import subprocess
import tomllib

STORE = Path("crates/nephos-store")
ADAPTER = STORE / "src/sqlite"
DRIVERS = {"sqlx", "sqlx-core", "sqlx-sqlite", "rusqlite", "libsqlite3-sys",
           "sqlite", "sqlite3", "diesel", "sea-orm", "tokio-rusqlite"}
DRIVER = re.compile(r"\b(?:" + "|".join(name.replace("-", "_") for name in DRIVERS - {"sqlite"}) + r")\b|(?<!::)\bsqlite\s*::")
SQL = re.compile(
    r'\b(?:select\s+[^";]+?\s+from|insert(?:\s+or\s+\w+)?\s+into|replace\s+into|'
    r'delete\s+from|update\s+\S+\s+set|(?:create|alter|drop)\s+(?:table|index|view)|pragma)\b',
    re.IGNORECASE,
)
HTTP = re.compile(r"\bfetch\s*(?:[(.]|\?\.)|\bnew\s+(?:XMLHttpRequest|EventSource|WebSocket)\b"
                  r"""|["']axios["']|/api/v1/""")


def has_driver(table):
    for key, value in table.items():
        if key in ("dependencies", "build-dependencies", "dev-dependencies"):
            for name, spec in value.items():
                package = spec.get("package", name) if isinstance(spec, dict) else name
                if package in DRIVERS:
                    return True
        elif isinstance(value, dict) and has_driver(value):
            return True
    return False


def violation(path, source):
    if path.parts[0] == "crates" and not path.is_relative_to(ADAPTER):
        if path.name == "Cargo.toml" and path != STORE / "Cargo.toml":
            if has_driver(tomllib.loads(source)):
                return "Database dependencies belong to nephos-store"
        if path.suffix == ".sql" or (path.suffix == ".rs" and
                                     (DRIVER.search(source) or SQL.search(source))):
            return "Move database access into nephos-store/src/sqlite"
    if path.parts[0] == "web" and path.parts[1] not in ("data", "tests"):
        if path.suffix in {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"}:
            if HTTP.search(source):
                return "Use a typed operation in web/data"
    return None


def check():
    files = subprocess.check_output(["git", "ls-files", "-z", "--cached", "--others",
                                     "--exclude-standard", "--", "crates", "web"])
    errors = []
    for name in files.decode().split("\0"):
        path = Path(name)
        if not path.is_file() or path.suffix not in {
            ".rs", ".sql", ".toml", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"
        }:
            continue
        reason = violation(path, path.read_text())
        if reason:
            errors.append(f"{path}: {reason}")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    check()
