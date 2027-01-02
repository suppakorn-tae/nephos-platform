-- Store non-secret Orb access metadata. Existing rows keep both values unknown.
ALTER TABLE workload ADD COLUMN has_ssh_password
    INTEGER CHECK (has_ssh_password IN (0, 1));
ALTER TABLE workload ADD COLUMN console_autologin
    INTEGER CHECK (console_autologin IN (0, 1));
