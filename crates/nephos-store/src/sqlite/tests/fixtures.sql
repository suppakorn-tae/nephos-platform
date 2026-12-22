-- Synthetic viewer, project resources and unrelated private activity.
INSERT INTO account(id,kind,username,display_name,created_at)
VALUES ('00000000-0000-4000-8000-000000000001','local','test','Test',0);
INSERT INTO project(id,name,created_at) VALUES
('00000000-0000-4000-8000-000000000002','lab',1),
('00000000-0000-4000-8000-000000000003','private',1);
INSERT INTO project_member(project_id,account_id,role,added_at)
SELECT project.id,account.id,'viewer',1 FROM project CROSS JOIN account WHERE project.name='lab';
INSERT INTO vpc(id,project_id,name,cidr,vni,created_at)
SELECT id,id,'network','10.0.0.0/24',rowid,1 FROM project;
INSERT INTO node(id,name,cpu_threads,ram_mib,disk_device,joined_at)
VALUES ('00000000-0000-4000-8000-000000000004','test',2,4096,'disk',0);
INSERT INTO storage_pool(id,node_id,name,size_bytes,reported_at)
SELECT id,id,'pool',10737418240,0 FROM node;
INSERT INTO volume(id,project_id,name,kind,size_gib,pool_id,created_at)
SELECT p.id,p.id,'data','data',1,s.id,1 FROM project p CROSS JOIN storage_pool s;
INSERT INTO workload(id,project_id,name,hostname,millivcpu,ram_mib,max_millivcpu,max_ram_mib,home_node_id,created_at,updated_at)
SELECT p.id,p.id,'test','test',1000,512,1000,512,n.id,1,1 FROM project p CROSS JOIN node n;
INSERT INTO audit_event(at,project_id,action,resource_type,resource_id)
SELECT CASE name WHEN 'lab' THEN 42 ELSE 99 END,id,'create','project',id FROM project;
