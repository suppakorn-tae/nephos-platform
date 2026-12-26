ALTER TABLE local_credential RENAME TO old_local_credential;
ALTER TABLE sso_identity RENAME TO old_sso_identity;

CREATE TABLE local_credential (
    account_id     TEXT    NOT NULL PRIMARY KEY,
    kind           TEXT    NOT NULL DEFAULT 'local' CHECK (kind IN ('local', 'sso')),
    password_hash  TEXT    NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    changed_at     INTEGER NOT NULL,
    FOREIGN KEY (account_id, kind) REFERENCES account (id, kind) ON DELETE CASCADE
) STRICT;

-- SSO over OpenID Connect: another way to sign in, nothing more (D-75).
-- Provider settings are in sso_provider, edited in the dashboard (A13).
CREATE TABLE sso_identity (
    account_id  TEXT    NOT NULL PRIMARY KEY,
    kind        TEXT    NOT NULL DEFAULT 'sso' CHECK (kind IN ('local', 'sso')),
    issuer      TEXT    NOT NULL CHECK (issuer LIKE 'https://%'),
    subject     TEXT    NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
    sso_only    INTEGER NOT NULL DEFAULT 0 CHECK (sso_only IN (0, 1)),
    linked_at   INTEGER NOT NULL,
    UNIQUE (issuer, subject),
    FOREIGN KEY (account_id, kind) REFERENCES account (id, kind) ON DELETE CASCADE
) STRICT;

INSERT INTO local_credential (account_id, kind, password_hash, changed_at)
SELECT account_id, kind, password_hash, changed_at FROM old_local_credential;
INSERT INTO sso_identity (account_id, kind, issuer, subject, linked_at)
SELECT account_id, kind, issuer, subject, linked_at FROM old_sso_identity;
DROP TABLE old_local_credential;
DROP TABLE old_sso_identity;

-- Unlink with DELETE. Never move credentials between accounts.
CREATE TRIGGER local_owner_fixed BEFORE UPDATE OF account_id ON local_credential
WHEN NEW.account_id <> OLD.account_id
BEGIN
    SELECT RAISE(ABORT, 'cannot transfer password');
END;

CREATE TRIGGER sso_binding_fixed BEFORE UPDATE OF account_id, issuer, subject ON sso_identity
WHEN NEW.account_id <> OLD.account_id OR NEW.issuer <> OLD.issuer OR NEW.subject <> OLD.subject
BEGIN
    SELECT RAISE(ABORT, 'cannot transfer SSO identity');
END;

-- Parent deletion cascades after the account has disappeared.
CREATE TRIGGER retain_password BEFORE DELETE ON local_credential
WHEN EXISTS (SELECT 1 FROM account WHERE id = OLD.account_id)
 AND NOT EXISTS (SELECT 1 FROM sso_identity WHERE account_id = OLD.account_id)
BEGIN
    SELECT RAISE(ABORT, 'last sign-in method');
END;

CREATE TRIGGER retain_sso BEFORE DELETE ON sso_identity
WHEN EXISTS (SELECT 1 FROM account WHERE id = OLD.account_id)
 AND (OLD.sso_only = 1 OR NOT EXISTS (SELECT 1 FROM local_credential WHERE account_id = OLD.account_id))
BEGIN
    SELECT RAISE(ABORT, 'SSO required or last sign-in method');
END;

CREATE TRIGGER password_setup_policy BEFORE INSERT ON local_credential
WHEN EXISTS (SELECT 1 FROM sso_identity WHERE account_id = NEW.account_id AND sso_only = 1)
BEGIN
    SELECT RAISE(ABORT, 'SSO required');
END;

CREATE TRIGGER password_change_policy BEFORE UPDATE OF password_hash ON local_credential
WHEN EXISTS (SELECT 1 FROM sso_identity WHERE account_id = OLD.account_id AND sso_only = 1)
BEGIN
    SELECT RAISE(ABORT, 'SSO required');
END;

-- Authentication looks up the method, independent of the account origin.
CREATE VIEW v_password_login AS
SELECT a.id AS account_id, a.username, c.password_hash
FROM account a JOIN local_credential c ON c.account_id = a.id
LEFT JOIN sso_identity i ON i.account_id = a.id
WHERE a.disabled_at IS NULL AND coalesce(i.sso_only, 0) = 0;

CREATE VIEW v_sso_login AS
SELECT a.id AS account_id, i.issuer, i.subject
FROM account a JOIN sso_identity i ON i.account_id = a.id
JOIN sso_provider p ON p.issuer = i.issuer
WHERE a.disabled_at IS NULL AND p.enabled = 1;
