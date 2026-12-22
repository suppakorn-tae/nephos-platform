-- A NIC may acquire a different hostname through either foreign key.
CREATE TRIGGER nic_hostname_unique_upd BEFORE UPDATE OF subnet_id, workload_id ON nic
WHEN EXISTS (
    SELECT 1 FROM nic o JOIN subnet os ON os.id = o.subnet_id JOIN workload ow ON ow.id = o.workload_id
    JOIN subnet ns ON ns.id = NEW.subnet_id JOIN workload nw ON nw.id = NEW.workload_id
    WHERE os.vpc_id = ns.vpc_id AND ow.hostname = nw.hostname AND o.id <> OLD.id)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;

-- Moving a whole subnet changes VPC membership without updating its NICs.
CREATE TRIGGER subnet_hostname_unique_upd BEFORE UPDATE OF vpc_id ON subnet
WHEN OLD.vpc_id <> NEW.vpc_id AND EXISTS (
    SELECT 1 FROM nic n JOIN workload w ON w.id = n.workload_id
    JOIN subnet s ON s.vpc_id = NEW.vpc_id JOIN nic o ON o.subnet_id = s.id
    JOIN workload ow ON ow.id = o.workload_id
    WHERE n.subnet_id = OLD.id AND ow.hostname = w.hostname)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;
