# Storage

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## S1

[Volumes](S1-volumes.png) · [Flow 1](../../flows/README.md#flow-1)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5

## S2

[Create volume](S2-create-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · An empty disk. Attach it to an Orb on the same node. · Cancel · train-data-2 · 200 · GiB · Volumes grow later, never shrink. · Node and pool · Free · 780 GiB · 2.4 TiB · 41% · atlas · 920 GiB · 10% · Node down · Attach to · optional · train-3 (forge-1) · Only Orbs on forge-1 are listed. · ml disk use after this · 1,070 GiB · no cap

## S3

[Volume details](S3-volume-details.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it.

## S4

[Attach volume](S4-attach-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Attach scratch-old · scratch-old is on hestia, so only Orbs on hestia can use it. · Cancel · Orb · Disks · web-1 · Running · 1 of 8 slots · scratch-2 · Stopped · Device · vdb · Hot attach · Yes, web-1 keeps running · Inside web-1, format and mount it once: · sudo mkfs.ext4 /dev/vdb

## S5

[Grow volume](S5-grow-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Grow dev-1-data · Grow to 150 GiB · Cancel · New size · 150 · GiB · Now 100 GiB. Volumes never shrink. · dev-1 sees the new size at once. Grow the file system inside it with resize2fs. · 100 GiB current · +50 GiB

**Visual guidance** Split the proposed disk size into current capacity and irreversible growth.

## S6

[Snapshots · row actions](S6-snapshots-row-menu.png) · [Flow 5](../../flows/README.md#flow-5)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · dev-1-data · 0.4 GiB · Delete · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Roll back volume

## S7

[Roll back](S7-roll-back.png) · [Flow 5](../../flows/README.md#flow-5)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · Delete · dev-1-data · 0.4 GiB · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Roll back dev-1-root? · Stop dev-1 and roll back · Cancel · dev-1-root goes back to before-upgrade (today, 09:02). Changes made after that are lost. · Stops, then starts again · Newer snapshots · None, nothing else is lost · Take a snapshot of the current state first · Named pre-rollback-1218.

## S8

[Backups](S8-backups.png) · [Flow 5](../../flows/README.md#flow-5)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1

## S9

[Turn on backups](S9-turn-on-backups.png) · [Flow 5](../../flows/README.md#flow-5)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Turn on backups for train-3 · Back up all disks attached to this Orb. · Turn on · Cancel · Destination · Home NAS · Recurring schedule · Daily interval · Every 1 day from enablement · Weekly calendar · Mondays at 03:00 UTC · Next scheduled run · Wed, 16 Dec 2026 at 14:20 UTC · Estimated until you turn on backups. · Keep · 7 · copies · Older copies are deleted after a new one finishes. · Disks included · Root · train-3-root (40 GiB) · Data · train-data (500 GiB) · Disks attached later are included in future backups. · First backup · Start now · Queue a backup now and keep the recurring schedule above. · Estimated backup size for the disks above: 395 GiB. · One compressed file per disk. train-3 keeps running.

## S10

[Restore](S10-restore.png) · [Flow 5](../../flows/README.md#flow-5)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Restore db-1 from today, 03:12 · Pick where the copy goes. The backup itself is never changed. · Cancel · Restore as · A new Orb · Safe: db-1 keeps running untouched. · Replace db-1’s disks · db-1 stops; its current disks are lost. · New Orb name · db-1-restore · Node · forge-1 (forge-2 isn’t answering) · db-1 is Unknown right now. A new Orb is the safe choice while forge-2 is down.

## S11

[Edit volume](S11-edit-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Edit volume · Storage / Save changes · Save changes · Cancel · Delete with Orb · No · A detached data volume stays on its current node and storage pool.

## S12

[Delete volume](S12-delete-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Delete scratch-old? · Delete volume · Cancel · This detached volume contains 50 GiB of allocated capacity. Deletion removes its data permanently.

## S13

[Detach volume](S13-detach-volume.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it. · Detach train-data from train-3? · Cancel · Unmount the filesystem inside the guest first. The volume stays on forge-1 after detachment. · Before · train-3 · After · forge-1 · Detached · →

**Visual guidance** Show the disk remaining on its node after detachment.

## S14

[Volume snapshot](S14-volume-snapshot.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it. · Volume snapshot · Storage / Take snapshot · Cancel · Name · before-training · Location · forge-1 · nvme-thin · This point-in-time copy shares a pool with the original volume.

## S15

[Delete snapshot](S15-delete-snapshot.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · Delete · dev-1-data · 0.4 GiB · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Delete clean-install? · Cancel · This removes the restore point for dev-1-root. The current disk contents stay unchanged. · Snapshot · Removed · Current disk · Unchanged

**Visual guidance** Distinguish the lost snapshot from the retained disk.

## S16

[Volume from snapshot](S16-volume-from-snapshot.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · Delete · dev-1-data · 0.4 GiB · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Volume from snapshot · Storage / Create volume · Cancel · Snapshot · clean-install · dev-1-root · dev-1-recovery · Size · 20 GiB · Pool · forge-1 · nvme-thin · The new volume is detached. The original disk is unchanged. · New volume · →

**Visual guidance** Show the snapshot and its detached copy as distinct resources.

## S17

[Wrong node](S17-wrong-node.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Wrong node · Attach volume · Close · scratch-old · hestia · Orb · dev-1 · forge-1 · Node mismatch · The volume and Orb must be on the same node. Pick an Orb on hestia. · Different nodes · Volume · scratch-old · Orb · dev-1 · ≠ · Choose another Orb

**Visual guidance** Compare node identities before attaching. A failed match blocks attachment.

## S18

[Turn off backups](S18-turn-off-backups.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Turn off backups for db-1? · Turn off · Cancel · No new scheduled runs will start. Existing restore points remain available.

## S19

[Run backup now](S19-run-backup-now.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Run backup now · Storage / Back up · Back up · Cancel · Destination · NAS backup folder · Disks · db-1-root, db-1-data · A full backup creates a compressed file for each disk. The regular schedule stays in place.

## S20

[Delete restore point](S20-delete-restore-point.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Delete the backup from 14 Dec at 03:12? · Delete backup · Cancel · Both disk files for this db-1 restore point will be deleted. Other runs are independent.

## S21

[Replace disks](S21-replace-disks.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Replace the disks of web-1? · Replace disks · Cancel · web-1 will stop. This will overwrite the current disk contents. · Restore point · 14 Dec at 03:05 · Root disk · web-1-root · 20 GiB · →

**Visual guidance** Map each restore point to the disk it overwrites. Block unresolved or ambiguous targets.

## S22

[Volume creation](S22-volume-creation.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Volume creation · Operation summary · Close · Target · Create dev-1-recovery · Running · Steps completed · 1 of 3 · Operation steps · Reserve pool space · Done · Create the thin volume · 3 · Confirm size and location · Waiting · You can close this panel · The new volume will be available on forge-1. · Operation ID · 0193e0a4-b42b-7b45-8967-54322b06b497 · View operation

## S23

[Volume deletion](S23-volume-deletion.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Volume deletion · Operation summary · Close · Target · Delete scratch-old · Running · Steps completed · 1 of 3 · Operation steps · Check for attachments · Done · Remove the thin volume · 3 · Release quota · Waiting · You can close this panel · The volume cannot be attached while deletion is in progress. · Operation ID · 0193e0a4-a148-7952-8863-6ae9c609109f · View operation

## S24

[Attachment progress](S24-attachment-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Attachment progress · Operation summary · Close · Target · Attach scratch-old · Running · Steps completed · 1 of 3 · Operation steps · Check node and attachment · Done · Attach disk to web-1 · 3 · Confirm device visibility · Waiting · You can close this panel · Mount the new device inside web-1 after it appears. · Operation ID · 0193e0a4-aa82-7f28-8022-e63b9ff46a83 · View operation

## S25

[Detachment progress](S25-detachment-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it. · Detachment progress · Operation summary · Close · Target · Detach train-data · Status · Running · Steps completed · 1 of 3 · Operation steps · 1 · Check attachment · Done · 2 · Remove the guest device · 3 · Mark volume available · Waiting · You can close this panel · The disk stays on forge-1 for later use. · Operation ID · 0193e0a4-9882-7cc2-8c67-2fd4a9432079 · View operation

## S26

[Growth progress](S26-growth-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it. · Growth progress · Operation summary · Close · Target · Grow train-data to 600 GiB · Status · Running · Steps completed · 2 of 4 · Operation steps · 1 · Check quota · Done · 2 · Extend the thin volume · 3 · Notify the VM of the new size · 4 · Verify disk capacity · Waiting · You can close this panel · The guest may still need a partition and filesystem resize. · Operation ID · 0193e0a4-a0e6-7cd0-81fb-2fdc37d2643b · View operation

## S27

[Snapshot creation](S27-snapshot-creation.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · train-data · In use · More · Take snapshot · Grow · Detach · Details · Snapshots · Observability · Activity · Size · 500 GiB · Used · 355 GiB (71%) · Attached to · train-3 · vdb · Node · forge-1 · Pool · nvme-thin · Created · 28 Nov 2026 by Mai · Delete with Orb · No · Backups · Through train-3 · off · ID · vol-7f2c91 · Disk throughput · Last 1 day · MiB/s · 400 · 300 · 200 · 100 · 0 · 18:00 · 18 Dec · 06:00 · 12:00 · read · write · train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it. · Snapshot creation · Operation summary · Close · Target · Snapshot train-data · Status · Running · Steps completed · 1 of 3 · Operation steps · 1 · Check thin pool · Done · 2 · Create the snapshot · 3 · Record the restore point · Waiting · You can close this panel · The volume remains attached to train-3 during the snapshot. · Operation ID · 0193e0a4-8e91-7c58-8443-a732f873b239 · View operation

## S28

[Snapshot deletion](S28-snapshot-deletion.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · Delete · dev-1-data · 0.4 GiB · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Snapshot deletion · Operation summary · Close · Target · Delete clean-install · Status · Running · Steps completed · 1 of 3 · Operation steps · Check references · Done · 2 · Remove snapshot volume · 3 · Refresh pool usage · Waiting · You can close this panel · Space shared with other disks remains allocated. · Operation ID · 0193e0a4-dda3-7862-89e9-a3511073ad65 · View operation

## S29

[Rollback progress](S29-rollback-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Snapshots · Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost. · (4) · Filter snapshots · Name · Orb · Taken · By · Space used · before-upgrade · dev-1-root · dev-1 · Today, 09:02 · Tae · 1.2 GiB · Roll back · Create volume · Delete · dev-1-data · 0.4 GiB · nightly-1217 · db-1-data · db-1 · 17 Dec, 02:00 · Mai · 6.1 GiB · clean-install · 2 Dec 2026, 10:15 · 3.8 GiB · Rows per page · 25 · 1–4 of 4 · 1 · Rollback progress · Operation summary · Close · Target · Restore dev-1-root · Status · Running · Steps completed · 2 of 4 · Operation steps · Check the restore point · Done · 2 · Confirm the Orb is stopped · 3 · Roll back the disk · 4 · Check disk state · Waiting · You can close this panel · Changes made after the snapshot are discarded for this disk. · Operation ID · 0193e0a4-10f5-7795-813c-eb7cd479907b · View operation

## S30

[Backup progress](S30-backup-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Backup progress · Operation summary · Close · Target · Back up db-1 · Status · Running · Steps completed · 2 of 5 · Operation steps · Check destination · Done · 2 · Snapshot both disks · 3 · Write compressed files · 4 · Remove temporary snapshots · Waiting · 5 · Record restore point · You can close this panel · The Orb keeps running during the copy. · Operation ID · 0193e0a4-8de6-77c4-8ac2-83ca0863694a · View operation

## S31

[Backup failed](S31-backup-failed.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Backup failed · Operation summary · Close · Target · Back up web-1 · Status · Failed · Steps completed · 2 of 4 · Operation steps · Check destination · Done · 2 · Take a temporary snapshot · 3 · Write the compressed file · 4 · Publish the restore point · Skipped · What to do next · The NAS is full. Free space or change the backup destination, then run another backup. · Operation ID · 0193e0a4-8de6-77c4-8ac2-83ca0863694a · View operation · Request ID · req-2609b6d67c120349

## S32

[Backup deletion](S32-backup-deletion.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Backup deletion · Operation summary · Close · Target · Delete backup of db-1 · Running · Steps completed · 1 of 3 · Operation steps · Check selected restore point · Done · 2 · Remove the disk files · 3 · Refresh the restore list · Waiting · You can close this panel · Other backup runs remain available. · Operation ID · 0193e0a4-055b-79fd-8146-3ee2c4481b4e · View operation

## S33

[Restore progress](S33-restore-progress.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Restore progress · Operation summary · Close · Target · Replace disks on web-1 · Running · Steps completed · 2 of 5 · Operation steps · Verify backup and target · Done · 2 · Stop web-1 · 3 · Overwrite web-1-root · 4 · Verify restored disk · Waiting · 5 · Start web-1 · You can close this panel · The original root disk is being overwritten. Wait for startup. · Operation ID · 0193e0a4-dc90-7460-8df8-449d19556087 · View operation

## S34

[Restore failed](S34-restore-failed.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Restore points · Every finished backup. Restore to a new Orb or over the old disks. · (11) · Filter by Orb · Orb · Last 30 days · Clear filters · Taken · Disks · Size · Status · db-1 · Today, 03:12 · db-1-root, db-1-data · 5.4 GiB · Finished · Restore · Delete · 17 Dec, 03:10 · 5.1 GiB · 16 Dec, 03:11 · 5.2 GiB · 15 Dec, 03:09 · 5.0 GiB · 14 Dec, 03:12 · web-1 · 14 Dec, 03:05 · web-1-root · 0.8 GiB · 13 Dec, 03:10 · 4.9 GiB · 12 Dec, 03:08 · 7 Dec, 03:04 · 0.7 GiB · 30 Nov, 03:06 · 23 Nov, 03:05 · Rows per page · 25 · 1–11 of 11 · 1 · Restore failed · Operation summary · Close · Target · Replace disks on web-1 · Failed · Steps completed · 1 of 4 · Operation steps · Verify backup and target · Done · 2 · Stop web-1 · 3 · Overwrite web-1-root · Skipped · 4 · Start web-1 · What to do next · Node unreachable. Check web-1’s state before retrying. · Operation ID · 0193e0a4-0b1d-72ec-8765-849f40d709a5 · View operation · Request ID · req-87b430bec3a39060

## S35

[Detached volume actions](S35-detached-volume-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Take snapshot · Delete volume

## S36

[Attached data volume actions](S36-attached-data-volume-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Volume · Volumes · Block disks for Orbs. A volume stays on its node’s pool. · (5) · Create volume · Filter by name or Orb · Status · Node · Name · Size · Used · Attached to · Pool · Snapshots · dev-1-root · In use · 20 GiB · 62% · dev-1 · forge-1 · nvme-thin · 2 · Details · Edit · Grow · dev-1-data · 100 GiB · 18% · 1 · train-data · 500 GiB · 71% · train-3 · 0 · db-1-data · Unknown · 200 GiB · 44% · db-1 · forge-2 · ssd-thin · scratch-old · Available · 50 GiB · 5% · — · hestia · hdd-thin · Attach · Rows per page · 25 · 1–5 of 5 · Take snapshot · Detach

## S37

[Backup actions](S37-backup-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · Backup · Backups · Copies of Orb disks on the NAS. They survive a lost node. · Orbs · (4) · Filter by Orb · Policy · Orb · Last backup · Next · Kept · Size on NAS · db-1 · Every 1 day · Today, 03:12 · Finished in 12 min · Tomorrow, 03:00 · 7 daily · 38 GiB · Edit schedule · Back up now · Restore points · train-3 · Off · — · Turn on backups · web-1 · Every 1 week · Today, 13:51 · Failed: NAS folder full · Mon 21 Dec, 03:00 · 4 weekly · 3 GiB · dev-1 · Rows per page · 25 · 1–4 of 4 · 1 · Turn off backups
