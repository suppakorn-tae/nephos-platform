-- Preserve project references while replacing the global name constraint.
CREATE TEMP TABLE saved_project AS SELECT rowid AS original_rowid, * FROM project;
DROP TABLE project;
CREATE TABLE project (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    description  TEXT,
    created_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,  -- counts toward D-66
    created_at   INTEGER NOT NULL,
    UNIQUE (created_by, name)
) STRICT;
INSERT INTO project (rowid, id, name, description, created_by, created_at)
SELECT original_rowid, id, name, description, created_by, created_at FROM saved_project;
DROP TABLE temp.saved_project;
