# Operations

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## O1

[Metrics explorer](O1-metrics-explorer.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · 16 Dec, 09:45 · train-3 · 66% · dev-1 · 16% · db-1 · 35% · web-1 · 4% · Series · (5) · Orb · Node · Value · Max · Min · forge-1 · 68% · 61% · 97% · 22% · 31% · 58% · forge-2 · Unknown · 40% · 51% · 29% · hestia · 6% · 11% · 2% · scratch-2 · —

## O2

[Pick a metric](O2-pick-a-metric.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · Series · (5) · Orb · Node · Value · Max · Min · train-3 · forge-1 · 68% · 61% · 97% · 22% · dev-1 · 31% · 58% · 4% · db-1 · forge-2 · Unknown · 40% · 51% · 29% · web-1 · hestia · 6% · 11% · 2% · scratch-2 · — · cpu · Active only · RESOURCE · Volume · Project · CATEGORY · CPU · Memory · Disk · Network · METRIC · CPU utilization · % of vCPU · CPU time · vCPU-seconds per second · CPU steal · % waiting for the host · Apply · Cancel

## O3

[Group by](O3-group-by.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · Series · (5) · Orb · Node · Value · Max · Min · train-3 · forge-1 · 68% · 61% · 97% · 22% · dev-1 · 31% · 58% · 4% · db-1 · forge-2 · Unknown · 40% · 51% · 29% · web-1 · hestia · 6% · 11% · 2% · scratch-2 · — · Find a label · GROUP BY · Image · Device (disk) · Interface

## O4

[No data](O4-no-data.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · Disk IOPS · Filter · node = atlas × · + Add filter · Aggregation · Mean · by · None · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · No data for this filter · No Orb in ml matches node = atlas. atlas has no Orbs from ml in the last 7 days. · Clear filter

## O5

[Alerts · incidents](O5-alerts-incidents.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (4) · Filter incidents · Status · Last 7 days · Clear filters · Alert · Policy · Resource · Started · Duration · forge-2 not answering · Node down · forge-2 · Today, 14:08 · 4 h 43 min · Open · Details · Acknowledge · lab-legacy uses a reserved range · Network conflict · lab-legacy · Today, 13:00 · 5 h 51 min · train-3 CPU above 80% for 15 min · High CPU · train-3 · Today, 11:40 · 1 h 05 min · Resolved · Backup failed: NAS folder full · Backup failed · web-1 · Today, 13:51 · 5 h 00 min · Acknowledged · Rows per page · 25 · 1–4 of 4 · 1

## O6

[Alerts · policies](O6-alerts-policies.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6

## O7

[Create alert policy](O7-create-alert-policy.png) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · Create alert policy · Nephos checks this every minute and rings the bell when it trips. · Cancel · Name · Memory pressure · Metric · Orb · Memory used · Aggregation · Mean per Orb · Above · 90 · % · for · 10 minutes · Preview · last 1 day · train-3 would have tripped twice · 100% · 75% · 50% · 25% · 0% · 18:00 · 18 Dec · 06:00 · 12:00 · Alert: 90% · dev-1 · train-3 · web-1 · Notify · Bell, for every member of ml · Email, Discord, webhook · Later

## O8

[Incident](O8-incident.png) · [Flow 8](../../flows/README.md#flow-8) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · train-3 CPU above 80% for 15 min · Resolved · Edit policy · Open in Metrics explorer · Incident · Policy · High CPU · Resource · train-3 · Started · Today, 11:40 · Ended · Today, 12:45 · Peak · 97% at 12:02 · Notified · Bell, 4 members · train-3 · CPU utilization · Today · % of 4 vCPU · 100% · 75% · 50% · 25% · 0% · 06:00 · 09:00 · 12:00 · 15:00 · 18:00 · Alert: 80% · 18 Dec, 12:02 · train-3 · mean · 97% · Timeline · (3) · When (UTC+7) · Event · Resolved: CPU below 80% for 5 min · Today, 11:58 · Tae acknowledged · Opened: CPU above 80% since 11:25

## O9

[Activity · time filter](O9-activity-time-filter.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 9](../../flows/README.md#flow-9)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Audit log · Event history · Who created, changed or deleted what in ml, from the cluster audit log. · Activity · (7) · Filter by resource or detail · Who · Action · Last 7 days · Clear filters · When (UTC+7) · Resource · Details · Today, 11:02 · Tae · Changed · Orb train-3 · Resized n1.medium to n1.large, live · Today, 09:02 · Created · Snapshot before-upgrade · Of dev-1-root and dev-1-data · Yesterday, 18:40 · DNS record api · CNAME to lb-1.train-net · Yesterday, 09:15 · Deleted · Orb web-0 · Root disk deleted with it · Yesterday, 02:00 · Mai · Snapshot nightly-1217 · Of db-1-data · 16 Dec, 21:03 · Quotas · vCPU cap 16 to 32 · 16 Dec, 20:55 · Member Nok · Role: Member to Viewer · Rows per page · 25 · 1–7 of 7 · 1 · TIME · Last 1 hour · Last 1 day · Last 30 days · Last 1 year · Custom range…

## O10

[Members](O10-members.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · Everything a member can do, plus people, roles, quotas and deleting ml. · Creates, uses and deletes Orbs, disks and networks in ml. · Sees everything in ml and changes nothing. · SSO users get their role here too. Nephos never reads roles from SSO groups.

## O11

[Add member](O11-add-member.png) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · Add member to ml · They see ml the next time they open Nephos. · Cancel · Person · g · Guest · guest · Local · Gun · gun@homelab · SSO · Grace · grace@homelab · SSO · Can also manage people and quotas. · Creates and uses resources. · Read only. · Not listed? An admin adds local users. SSO users appear after their first sign-in.

## O12

[Change role](O12-change-role.png) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · People, roles, quotas · Creates and uses resources · Read only · Remove from ml

## O13

[Quotas](O13-quotas.png) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Project · Quotas · Edit quotas · Caps for ml. Nephos checks them when something is created. · Resource · Used · Cap · Cap comes from · vCPU · 12 of 32 · 32 · Set for ml · RAM · 22 of 64 GiB · 64 GiB · Disk · 870 GiB · no cap · No cap · Cluster default (none) · Pseudo public IPs · 3 of 5 · 5 · Cluster default · Orbs · 6 · no cap

## O14

[Edit quotas](O14-edit-quotas.png) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Project · Quotas · Edit quotas · Caps for ml. Nephos checks them when something is created. · Resource · Used · Cap · Cap comes from · vCPU · 12 of 32 · 32 · Set for ml · RAM · 22 of 64 GiB · 64 GiB · Disk · 870 GiB · no cap · No cap · Cluster default (none) · Pseudo public IPs · 3 of 5 · 5 · Cluster default · Orbs · 6 · no cap · Edit quotas for ml · Only owners can change these. · Save · Cancel · vCPU · up to 3 decimal places · 64 · GiB · Empty: use the cluster default, no cap. · Empty: use the cluster default, 5. · Empty: no cap. · Empty means no cap of its own. 0 means none. With 0 pseudo public IPs, new Orbs in ml get none.

## O15

[Project settings](O15-project-settings.png) · [Flow 3](../../flows/README.md#flow-3)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Project · Settings · Only owners can change these. · General · Project name · Used in DNS names. Renaming doesn’t rename Orbs. · Description · optional · Save · Delete project · Delete every Orb, volume, VPC and backup in ml first. This can’t be undone. · ml still has 6 Orbs and 3 VPCs.

## O16

[Delete project](O16-delete-project.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 3](../../flows/README.md#flow-3)

Services · S · scratch · Search resources, services and docs · / · 1 node down · TK · Project · Settings · Only owners can change these. · Delete project · scratch is empty. Deleting it frees one of your 5 projects. · Delete scratch? · Delete scratch · Cancel · This can’t be undone. Members lose access to scratch. · Type scratch to confirm · Enter the project name

## O17

[Save to dashboard](O17-save-to-dashboard.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · Project ml / Save chart · Save chart · Cancel · Chart name · Orb CPU utilization · Destination · New dashboard · Dashboard name · Training overview · Project · The chart saves the metric query and grouping so the dashboard can fetch current values.

## O18

[Edit dashboard](O18-edit-dashboard.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · Edit dashboard · Project ml / Save dashboard · Save dashboard · Cancel · Dashboard name · Training overview · Chart 1 · CPU utilization by Orb · Chart 2 · Memory usage by Orb · Time range · Last 6 hours · Changing a saved chart leaves the underlying metric samples intact.

## O19

[Delete dashboard](O19-delete-dashboard.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Metrics explorer · Create alert · Save to dashboard · Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 11 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · Builder · Query · Metric · Orb · CPU utilization · Filter · project = ml × · + Add filter · Aggregation · Mean · by · Orb × · Alignment period · 5 minutes · mean · Chart · Line · Stacked area · Bar · Heatmap · Threshold line · optional · 80 · % · Mean by Orb · 5 min · % of each Orb’s vCPU · 100% · 75% · 50% · 25% · 0% · 11 Dec · 12 Dec · 13 Dec · 14 Dec · 15 Dec · 16 Dec · 17 Dec · 18 Dec · Alert: 80% · Delete Training overview? · Delete · Cancel · The dashboard and its saved chart queries will be removed from ml. Recorded metrics and alert policies stay available.

## O20

[Custom alert actions](O20-custom-alert-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · Delete policy

## O21

[Built-in alert actions](O21-built-in-alert-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · View incidents

## O22

[Edit alert policy](O22-edit-alert-policy.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · Edit alert policy · Project ml / Save policy · Save policy · Cancel · Policy name · Metric · CPU utilization · Above 80% · Duration · 15 minutes · A sustained breach opens an incident. Short spikes do not satisfy the duration.

## O23

[Preview condition](O23-preview-condition.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · Preview condition · Project ml · Close · Target · train-3 · Threshold · Above 80% for 15 minutes · Latest sample · 84% · Time above limit · 9 minutes · Next step · The current breach is too short to trigger the policy. Preview does not send a notification. · 9 min above 80% · 6 more min needed

**Visual guidance** Compare uninterrupted time above threshold to the required duration. Only use continuous evaluated samples. Hide elapsed time across gaps or when evaluation rules are unknown. Never infer notification delivery.

## O24

[Delete alert policy](O24-delete-alert-policy.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (6) · Filter policies · Policy · Condition · Applies to · Open · On · High CPU · CPU utilization > 80% for 15 min · All Orbs in ml · 0 · Edit · Preview · Quota near cap · Any quota > 90% used · Network conflict · Built in: a VPC range becomes reserved · VPCs owned by ml · 1 · Turn off · Node down · Built in: node stops answering · Nodes running ml’s Orbs · Backup failed · Built in: a backup job fails · Orbs with backups · Low disk · Disk used > 90% for 30 min · train-data, db-1-data · Rows per page · 25 · 1–6 of 6 · Delete the High CPU policy? · Delete policy · Cancel · New CPU samples will no longer open incidents under this policy.

## O25

[Acknowledge incident](O25-acknowledge-incident.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Monitoring · Alerts · Create policy · Problems in ml. They ring the bell; other channels come later. · Incidents · 2 · Policies · (4) · Filter incidents · Status · Last 7 days · Clear filters · Alert · Policy · Resource · Started · Duration · forge-2 not answering · Node down · forge-2 · Today, 14:08 · 4 h 43 min · Open · Details · Acknowledge · lab-legacy uses a reserved range · Network conflict · lab-legacy · Today, 13:00 · 5 h 51 min · train-3 CPU above 80% for 15 min · High CPU · train-3 · Today, 11:40 · 1 h 05 min · Resolved · Backup failed: NAS folder full · Backup failed · web-1 · Today, 13:51 · 5 h 00 min · Acknowledged · Rows per page · 25 · 1–4 of 4 · 1 · Acknowledge the failed backup? · Cancel · This records that you are investigating. The backup still needs attention. Open Backups to review the failure.

## O26

[Audit event details](O26-audit-event-details.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Audit log · Event history · Who created, changed or deleted what in ml, from the cluster audit log. · Activity · (7) · Filter by resource or detail · Who · Action · Last 7 days · Clear filters · When (UTC+7) · Resource · Details · Today, 11:02 · Tae · Changed · Orb train-3 · Resized n1.medium to n1.large, live · Today, 09:02 · Created · Snapshot before-upgrade · Of dev-1-root and dev-1-data · Yesterday, 18:40 · DNS record api · CNAME to lb-1.train-net · Yesterday, 09:15 · Deleted · Orb web-0 · Root disk deleted with it · Yesterday, 02:00 · Mai · Snapshot nightly-1217 · Of db-1-data · 16 Dec, 21:03 · Quotas · vCPU cap 16 to 32 · 16 Dec, 20:55 · Member Nok · Role: Member to Viewer · Rows per page · 25 · 1–7 of 7 · 1 · Audit event details · Project ml · Close · Event · Snapshot created · Actor · dev-1 · Snapshot · before-upgrade · Result · Succeeded · Next step · Use the resource name and event time to find related activity on the Orb.

## O27

[Member actions](O27-member-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · Everything a member can do, plus people, roles, quotas and deleting ml. · Creates, uses and deletes Orbs, disks and networks in ml. · Sees everything in ml and changes nothing. · SSO users get their role here too. Nephos never reads roles from SSO groups.

## O28

[Remove member](O28-remove-member.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · Everything a member can do, plus people, roles, quotas and deleting ml. · Creates, uses and deletes Orbs, disks and networks in ml. · Sees everything in ml and changes nothing. · SSO users get their role here too. Nephos never reads roles from SSO groups. · Remove Mai from ml? · Remove member · Cancel · Mai will lose access through this project membership. Her account and membership in other projects are unchanged.

## O29

[Last owner](O29-last-owner.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Identity · Members · People in ml and their roles. Only owners add people or change roles. · (4) · Add member · Filter members · Role · Name · Account · Added · Last active · Tae · tae · Local · Owner · 2 Oct 2026 · Now · Change role · Remove · Mai · mai@homelab · SSO · Member · 3 Oct 2026 · Today · Pim · pim · 10 Oct 2026 · Yesterday · Nok · nok@homelab · Viewer · 1 Nov 2026 · 3 days ago · Rows per page · 25 · 1–4 of 4 · 1 · Everything a member can do, plus people, roles, quotas and deleting ml. · Creates, uses and deletes Orbs, disks and networks in ml. · Sees everything in ml and changes nothing. · SSO users get their role here too. Nephos never reads roles from SSO groups. · Last owner · Project ml · Close · Project · Current owner · Requested role · An owner is required · Promote another member to owner before changing the role of the last owner. · View project members

## O30

[Project still in use](O30-project-still-in-use.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Project · Settings · Only owners can change these. · General · Project name · Used in DNS names. Renaming doesn’t rename Orbs. · Description · optional · Save · Delete project · Delete every Orb, volume, VPC and backup in ml first. This can’t be undone. · ml still has 6 Orbs and 3 VPCs. · Project still in use · Close · Orbs · 6 · Volumes · 5 · VPCs · 4 · Resources block deletion · Delete or move the project resources first. Deleting a project requires an empty project. · Back to project settings

**Visual guidance** Compare blocking resource counts on one scale. Do not turn them into a completion percentage. Hide unavailable counts instead of treating them as zero.
