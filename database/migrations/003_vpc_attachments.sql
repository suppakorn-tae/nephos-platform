-- The same predicates validate existing snapshots and post-update rows.
CREATE VIEW v_invalid_nic_access AS
SELECT n.id AS nic_id, n.subnet_id, n.workload_id, v.id AS vpc_id, w.project_id
FROM nic n JOIN workload w ON w.id = n.workload_id
JOIN subnet s ON s.id = n.subnet_id JOIN vpc v ON v.id = s.vpc_id
WHERE v.project_id <> w.project_id AND NOT EXISTS (
    SELECT 1 FROM vpc_share vs WHERE vs.vpc_id = v.id AND vs.project_id = w.project_id);

CREATE VIEW v_invalid_nic_group AS
SELECT n.id AS nic_id, n.subnet_id, g.id AS group_id
FROM nic_security_group a JOIN nic n ON n.id = a.nic_id
JOIN subnet s ON s.id = n.subnet_id JOIN security_group g ON g.id = a.group_id
WHERE g.vpc_id <> s.vpc_id;

DROP TRIGGER nic_vpc_visible_upd;
CREATE TRIGGER nic_vpc_visible_upd AFTER UPDATE OF subnet_id, workload_id ON nic
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE nic_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'subnet is not in a VPC owned by or shared with the workload''s project'); END;

CREATE TRIGGER subnet_attachments_upd AFTER UPDATE OF vpc_id ON subnet
WHEN NEW.vpc_id <> OLD.vpc_id
BEGIN
    SELECT RAISE(ABORT, 'workload project lacks VPC access')
    WHERE EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE subnet_id = NEW.id);
    SELECT RAISE(ABORT, 'security group belongs to another VPC')
    WHERE EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE subnet_id = NEW.id);
END;

CREATE TRIGGER workload_vpc_access AFTER UPDATE OF project_id ON workload
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE workload_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'workload project lacks VPC access'); END;

CREATE TRIGGER vpc_owner_access AFTER UPDATE OF project_id ON vpc
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = NEW.id)
  OR EXISTS (SELECT 1 FROM vpc_share WHERE vpc_id = NEW.id AND project_id = NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'invalid VPC ownership or sharing'); END;

CREATE TRIGGER vpc_share_in_use AFTER DELETE ON vpc_share
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = OLD.vpc_id AND project_id = OLD.project_id)
BEGIN SELECT RAISE(ABORT, 'VPC share in use'); END;

CREATE TRIGGER vpc_share_access_upd AFTER UPDATE OF vpc_id, project_id ON vpc_share
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = OLD.vpc_id AND project_id = OLD.project_id)
  OR EXISTS (SELECT 1 FROM vpc WHERE id = NEW.vpc_id AND project_id = NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'invalid VPC share or share in use'); END;

CREATE TRIGGER nic_group_move AFTER UPDATE OF subnet_id ON nic
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE nic_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER nic_sg_same_vpc_upd AFTER UPDATE OF nic_id, group_id ON nic_security_group
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE nic_id = NEW.nic_id AND group_id = NEW.group_id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER security_group_move AFTER UPDATE OF vpc_id ON security_group
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE group_id = NEW.id)
  OR EXISTS (SELECT 1 FROM security_rule r JOIN security_group a ON a.id = r.group_id
             JOIN security_group b ON b.id = r.remote_group_id
             WHERE NEW.id IN (a.id, b.id) AND a.vpc_id <> b.vpc_id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER security_rule_remote_same_vpc_upd AFTER UPDATE OF group_id, remote_group_id ON security_rule
WHEN NEW.remote_group_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM security_group a JOIN security_group b ON b.id = NEW.remote_group_id
    WHERE a.id = NEW.group_id AND a.vpc_id <> b.vpc_id)
BEGIN SELECT RAISE(ABORT, 'remote group belongs to another VPC'); END;
