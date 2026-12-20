# v0.5.0 · Data recovery

[Roadmap](../README.md)

Snapshot, roll back, back up and restore a known file. Compare its digest. Recover an independent database copy with correct ownership and pending operations.

Order | Task | Package
---:|---|---
1075 | [B33-createSnapshot-contract · Define request fixtures for createSnapshot](B33.md#b33-createsnapshot-contract) | Snapshots and rollback
1076 | [B33-deleteSnapshot-contract · Define request fixtures for deleteSnapshot](B33.md#b33-deletesnapshot-contract) | Snapshots and rollback
1077 | [B33-getSnapshot-contract · Define request fixtures for getSnapshot](B33.md#b33-getsnapshot-contract) | Snapshots and rollback
1078 | [B33-listSnapshots-contract · Define request fixtures for listSnapshots](B33.md#b33-listsnapshots-contract) | Snapshots and rollback
1079 | [B33-rollbackSnapshot-contract · Define request fixtures for rollbackSnapshot](B33.md#b33-rollbacksnapshot-contract) | Snapshots and rollback
1080 | [B33-takeOrbSnapshot-contract · Define request fixtures for takeOrbSnapshot](B33.md#b33-takeorbsnapshot-contract) | Snapshots and rollback
1081 | [B34-disableBackups-contract · Define request fixtures for disableBackups](B34.md#b34-disablebackups-contract) | Backup policies and runs
1082 | [B34-getBackupPolicy-contract · Define request fixtures for getBackupPolicy](B34.md#b34-getbackuppolicy-contract) | Backup policies and runs
1083 | [B34-listBackupPolicies-contract · Define request fixtures for listBackupPolicies](B34.md#b34-listbackuppolicies-contract) | Backup policies and runs
1084 | [B34-listBackups-contract · Define request fixtures for listBackups](B34.md#b34-listbackups-contract) | Backup policies and runs
1085 | [B34-runBackupNow-contract · Define request fixtures for runBackupNow](B34.md#b34-runbackupnow-contract) | Backup policies and runs
1086 | [B34-setBackupPolicy-contract · Define request fixtures for setBackupPolicy](B34.md#b34-setbackuppolicy-contract) | Backup policies and runs
1087 | [B35-deleteBackup-contract · Define request fixtures for deleteBackup](B35.md#b35-deletebackup-contract) | Restore points
1088 | [B35-getBackup-contract · Define request fixtures for getBackup](B35.md#b35-getbackup-contract) | Restore points
1089 | [B35-restoreBackup-contract · Define request fixtures for restoreBackup](B35.md#b35-restorebackup-contract) | Restore points
1090 | [B36-copyDatabaseNow-contract · Define request fixtures for copyDatabaseNow](B36.md#b36-copydatabasenow-contract) | Database copies
1091 | [B36-copyDatabaseNow-handler · Implement copyDatabaseNow](B36.md#b36-copydatabasenow-handler) | Database copies
1092 | [B36-copyDatabaseNow-errors · Verify rejected requests for copyDatabaseNow](B36.md#b36-copydatabasenow-errors) | Database copies
1093 | [B36-copyDatabaseNow-job · Verify job recovery for copyDatabaseNow](B36.md#b36-copydatabasenow-job) | Database copies
1094 | [B36-listBackupRuns-contract · Define request fixtures for listBackupRuns](B36.md#b36-listbackupruns-contract) | Database copies
1095 | [B36-listBackupRuns-handler · Implement listBackupRuns](B36.md#b36-listbackupruns-handler) | Database copies
1096 | [B36-listBackupRuns-errors · Verify rejected requests for listBackupRuns](B36.md#b36-listbackupruns-errors) | Database copies
1102 | [B33-createSnapshot-handler · Implement createSnapshot](B33.md#b33-createsnapshot-handler) | Snapshots and rollback
1103 | [B33-createSnapshot-errors · Verify rejected requests for createSnapshot](B33.md#b33-createsnapshot-errors) | Snapshots and rollback
1104 | [B33-createSnapshot-job · Verify job recovery for createSnapshot](B33.md#b33-createsnapshot-job) | Snapshots and rollback
1105 | [B33-deleteSnapshot-handler · Implement deleteSnapshot](B33.md#b33-deletesnapshot-handler) | Snapshots and rollback
1106 | [B33-deleteSnapshot-errors · Verify rejected requests for deleteSnapshot](B33.md#b33-deletesnapshot-errors) | Snapshots and rollback
1107 | [B33-deleteSnapshot-job · Verify job recovery for deleteSnapshot](B33.md#b33-deletesnapshot-job) | Snapshots and rollback
1108 | [B33-getSnapshot-handler · Implement getSnapshot](B33.md#b33-getsnapshot-handler) | Snapshots and rollback
1109 | [B33-getSnapshot-errors · Verify rejected requests for getSnapshot](B33.md#b33-getsnapshot-errors) | Snapshots and rollback
1110 | [B33-listSnapshots-handler · Implement listSnapshots](B33.md#b33-listsnapshots-handler) | Snapshots and rollback
1111 | [B33-listSnapshots-errors · Verify rejected requests for listSnapshots](B33.md#b33-listsnapshots-errors) | Snapshots and rollback
1112 | [B33-rollbackSnapshot-handler · Implement rollbackSnapshot](B33.md#b33-rollbacksnapshot-handler) | Snapshots and rollback
1113 | [B33-rollbackSnapshot-errors · Verify rejected requests for rollbackSnapshot](B33.md#b33-rollbacksnapshot-errors) | Snapshots and rollback
1114 | [B33-rollbackSnapshot-job · Verify job recovery for rollbackSnapshot](B33.md#b33-rollbacksnapshot-job) | Snapshots and rollback
1115 | [B33-takeOrbSnapshot-handler · Implement takeOrbSnapshot](B33.md#b33-takeorbsnapshot-handler) | Snapshots and rollback
1116 | [B33-takeOrbSnapshot-errors · Verify rejected requests for takeOrbSnapshot](B33.md#b33-takeorbsnapshot-errors) | Snapshots and rollback
1117 | [B33-takeOrbSnapshot-job · Verify job recovery for takeOrbSnapshot](B33.md#b33-takeorbsnapshot-job) | Snapshots and rollback
1118 | [B34-disableBackups-handler · Implement disableBackups](B34.md#b34-disablebackups-handler) | Backup policies and runs
1119 | [B34-disableBackups-errors · Verify rejected requests for disableBackups](B34.md#b34-disablebackups-errors) | Backup policies and runs
1120 | [B34-getBackupPolicy-handler · Implement getBackupPolicy](B34.md#b34-getbackuppolicy-handler) | Backup policies and runs
1121 | [B34-getBackupPolicy-errors · Verify rejected requests for getBackupPolicy](B34.md#b34-getbackuppolicy-errors) | Backup policies and runs
1122 | [B34-listBackupPolicies-handler · Implement listBackupPolicies](B34.md#b34-listbackuppolicies-handler) | Backup policies and runs
1123 | [B34-listBackupPolicies-errors · Verify rejected requests for listBackupPolicies](B34.md#b34-listbackuppolicies-errors) | Backup policies and runs
1124 | [B34-listBackups-handler · Implement listBackups](B34.md#b34-listbackups-handler) | Backup policies and runs
1125 | [B34-listBackups-errors · Verify rejected requests for listBackups](B34.md#b34-listbackups-errors) | Backup policies and runs
1126 | [B34-runBackupNow-handler · Implement runBackupNow](B34.md#b34-runbackupnow-handler) | Backup policies and runs
1127 | [B34-runBackupNow-errors · Verify rejected requests for runBackupNow](B34.md#b34-runbackupnow-errors) | Backup policies and runs
1128 | [B34-runBackupNow-job · Verify job recovery for runBackupNow](B34.md#b34-runbackupnow-job) | Backup policies and runs
1129 | [B34-setBackupPolicy-handler · Implement setBackupPolicy](B34.md#b34-setbackuppolicy-handler) | Backup policies and runs
1130 | [B34-setBackupPolicy-errors · Verify rejected requests for setBackupPolicy](B34.md#b34-setbackuppolicy-errors) | Backup policies and runs
1131 | [B35-deleteBackup-handler · Implement deleteBackup](B35.md#b35-deletebackup-handler) | Restore points
1132 | [B35-deleteBackup-errors · Verify rejected requests for deleteBackup](B35.md#b35-deletebackup-errors) | Restore points
1133 | [B35-deleteBackup-job · Verify job recovery for deleteBackup](B35.md#b35-deletebackup-job) | Restore points
1134 | [B35-getBackup-handler · Implement getBackup](B35.md#b35-getbackup-handler) | Restore points
1135 | [B35-getBackup-errors · Verify rejected requests for getBackup](B35.md#b35-getbackup-errors) | Restore points
1136 | [B35-restoreBackup-handler · Implement restoreBackup](B35.md#b35-restorebackup-handler) | Restore points
1137 | [B35-restoreBackup-errors · Verify rejected requests for restoreBackup](B35.md#b35-restorebackup-errors) | Restore points
1138 | [B35-restoreBackup-job · Verify job recovery for restoreBackup](B35.md#b35-restorebackup-job) | Restore points
1139 | [U33-C23 · Render C23 Snapshots · take snapshot](U33.md#u33-c23) | Snapshots and rollback
1140 | [I11-C23 · Exercise C23 Snapshots · take snapshot](I11.md#i11-c23) | Recovery integration
1141 | [U33-C43 · Render C43 Snapshot progress](U33.md#u33-c43) | Snapshots and rollback
1142 | [I11-C43 · Exercise C43 Snapshot progress](I11.md#i11-c43) | Recovery integration
1143 | [U33-S14 · Render S14 Volume snapshot](U33.md#u33-s14) | Snapshots and rollback
1144 | [I11-S14 · Exercise S14 Volume snapshot](I11.md#i11-s14) | Recovery integration
1145 | [U33-S15 · Render S15 Delete snapshot](U33.md#u33-s15) | Snapshots and rollback
1146 | [I11-S15 · Exercise S15 Delete snapshot](I11.md#i11-s15) | Recovery integration
1147 | [U33-S16 · Render S16 Volume from snapshot](U33.md#u33-s16) | Snapshots and rollback
1148 | [I11-S16 · Exercise S16 Volume from snapshot](I11.md#i11-s16) | Recovery integration
1149 | [U33-S27 · Render S27 Snapshot creation](U33.md#u33-s27) | Snapshots and rollback
1150 | [I11-S27 · Exercise S27 Snapshot creation](I11.md#i11-s27) | Recovery integration
1151 | [U33-S28 · Render S28 Snapshot deletion](U33.md#u33-s28) | Snapshots and rollback
1152 | [I11-S28 · Exercise S28 Snapshot deletion](I11.md#i11-s28) | Recovery integration
1153 | [U33-S29 · Render S29 Rollback progress](U33.md#u33-s29) | Snapshots and rollback
1154 | [I11-S29 · Exercise S29 Rollback progress](I11.md#i11-s29) | Recovery integration
1155 | [U33-S6 · Render S6 Snapshots · row menu](U33.md#u33-s6) | Snapshots and rollback
1156 | [I11-S6 · Exercise S6 Snapshots · row menu](I11.md#i11-s6) | Recovery integration
1157 | [U33-S7 · Render S7 Roll back](U33.md#u33-s7) | Snapshots and rollback
1158 | [I11-S7 · Exercise S7 Roll back](I11.md#i11-s7) | Recovery integration
1159 | [U34-S18 · Render S18 Turn off backups](U34.md#u34-s18) | Backup policies and runs
1160 | [I11-S18 · Exercise S18 Turn off backups](I11.md#i11-s18) | Recovery integration
1161 | [U34-S19 · Render S19 Run backup now](U34.md#u34-s19) | Backup policies and runs
1162 | [I11-S19 · Exercise S19 Run backup now](I11.md#i11-s19) | Recovery integration
1163 | [U34-S30 · Render S30 Backup progress](U34.md#u34-s30) | Backup policies and runs
1164 | [I11-S30 · Exercise S30 Backup progress](I11.md#i11-s30) | Recovery integration
1165 | [U34-S31 · Render S31 Backup failed](U34.md#u34-s31) | Backup policies and runs
1166 | [I11-S31 · Exercise S31 Backup failed](I11.md#i11-s31) | Recovery integration
1167 | [U34-S8 · Render S8 Backups](U34.md#u34-s8) | Backup policies and runs
1168 | [I11-S8 · Exercise S8 Backups](I11.md#i11-s8) | Recovery integration
1169 | [U34-S9 · Render S9 Turn on backups](U34.md#u34-s9) | Backup policies and runs
1170 | [I11-S9 · Exercise S9 Turn on backups](I11.md#i11-s9) | Recovery integration
1171 | [U35-S10 · Render S10 Restore](U35.md#u35-s10) | Restore points
1172 | [I11-S10 · Exercise S10 Restore](I11.md#i11-s10) | Recovery integration
1173 | [U35-S20 · Render S20 Delete restore point](U35.md#u35-s20) | Restore points
1174 | [I11-S20 · Exercise S20 Delete restore point](I11.md#i11-s20) | Recovery integration
1175 | [U35-S21 · Render S21 Replace disks](U35.md#u35-s21) | Restore points
1176 | [I11-S21 · Exercise S21 Replace disks](I11.md#i11-s21) | Recovery integration
1177 | [U35-S32 · Render S32 Backup deletion](U35.md#u35-s32) | Restore points
1178 | [I11-S32 · Exercise S32 Backup deletion](I11.md#i11-s32) | Recovery integration
1179 | [U35-S33 · Render S33 Restore progress](U35.md#u35-s33) | Restore points
1180 | [I11-S33 · Exercise S33 Restore progress](I11.md#i11-s33) | Recovery integration
1181 | [U35-S34 · Render S34 Restore failed](U35.md#u35-s34) | Restore points
1182 | [I11-S34 · Exercise S34 Restore failed](I11.md#i11-s34) | Recovery integration
1183 | [U35-S37 · Render S37 Backup actions](U35.md#u35-s37) | Restore points
1184 | [I11-S37 · Exercise S37 Backup actions](I11.md#i11-s37) | Recovery integration
1185 | [U36-A21 · Render A21 Backups](U36.md#u36-a21) | Database copies
1186 | [I11-A21 · Exercise A21 Backups](I11.md#i11-a21) | Recovery integration
1187 | [U36-A70 · Render A70 Database copy](U36.md#u36-a70) | Database copies
1188 | [I11-A70 · Exercise A70 Database copy](I11.md#i11-a70) | Recovery integration
1189 | [U36-A71 · Render A71 Backup folder full](U36.md#u36-a71) | Database copies
1190 | [I11-A71 · Exercise A71 Backup folder full](I11.md#i11-a71) | Recovery integration
1191 | [I11-flow · Verify Recovery integration](I11.md#i11-flow) | Recovery integration
1192 | [R5-demo · Demonstrate v0.5.0](R5.md#r5-demo) | Data recovery
1193 | [R5-evidence · Check evidence for v0.5.0](R5.md#r5-evidence) | Data recovery
1194 | [R5-ship · Record approved release v0.5.0](R5.md#r5-ship) | Data recovery
