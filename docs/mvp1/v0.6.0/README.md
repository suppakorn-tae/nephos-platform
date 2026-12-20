# v0.6.0 · Feature complete

[Roadmap](../README.md)

Trigger an incident from a real workload, acknowledge it and trace activity. Require passing evidence for all 190 operations and 274 screens, including C1–C53. Freeze MVP 1 scope.

Order | Task | Package
---:|---|---
1195 | [B37-listMetricDescriptors-contract · Define request fixtures for listMetricDescriptors](B37.md#b37-listmetricdescriptors-contract) | Metrics queries
1196 | [B37-queryClusterMetrics-contract · Define request fixtures for queryClusterMetrics](B37.md#b37-queryclustermetrics-contract) | Metrics queries
1197 | [B37-queryMetrics-contract · Define request fixtures for queryMetrics](B37.md#b37-querymetrics-contract) | Metrics queries
1198 | [B38-createDashboard-contract · Define request fixtures for createDashboard](B38.md#b38-createdashboard-contract) | Saved dashboards
1199 | [B38-deleteDashboard-contract · Define request fixtures for deleteDashboard](B38.md#b38-deletedashboard-contract) | Saved dashboards
1200 | [B38-getDashboard-contract · Define request fixtures for getDashboard](B38.md#b38-getdashboard-contract) | Saved dashboards
1201 | [B38-listDashboards-contract · Define request fixtures for listDashboards](B38.md#b38-listdashboards-contract) | Saved dashboards
1202 | [B38-updateDashboard-contract · Define request fixtures for updateDashboard](B38.md#b38-updatedashboard-contract) | Saved dashboards
1203 | [B39-createAlertPolicy-contract · Define request fixtures for createAlertPolicy](B39.md#b39-createalertpolicy-contract) | Alert rules
1204 | [B39-deleteAlertPolicy-contract · Define request fixtures for deleteAlertPolicy](B39.md#b39-deletealertpolicy-contract) | Alert rules
1205 | [B39-getAlertPolicy-contract · Define request fixtures for getAlertPolicy](B39.md#b39-getalertpolicy-contract) | Alert rules
1206 | [B39-listAlertPolicies-contract · Define request fixtures for listAlertPolicies](B39.md#b39-listalertpolicies-contract) | Alert rules
1207 | [B39-previewAlertPolicy-contract · Define request fixtures for previewAlertPolicy](B39.md#b39-previewalertpolicy-contract) | Alert rules
1208 | [B39-updateAlertPolicy-contract · Define request fixtures for updateAlertPolicy](B39.md#b39-updatealertpolicy-contract) | Alert rules
1209 | [B40-acknowledgeIncident-contract · Define request fixtures for acknowledgeIncident](B40.md#b40-acknowledgeincident-contract) | Incident handling
1210 | [B40-getIncident-contract · Define request fixtures for getIncident](B40.md#b40-getincident-contract) | Incident handling
1211 | [B40-listClusterIncidents-contract · Define request fixtures for listClusterIncidents](B40.md#b40-listclusterincidents-contract) | Incident handling
1212 | [B40-listIncidents-contract · Define request fixtures for listIncidents](B40.md#b40-listincidents-contract) | Incident handling
1213 | [B41-listAuditEvents-contract · Define request fixtures for listAuditEvents](B41.md#b41-listauditevents-contract) | Audit and search
1214 | [B41-listAuditEvents-handler · Implement listAuditEvents](B41.md#b41-listauditevents-handler) | Audit and search
1215 | [B41-listAuditEvents-errors · Verify rejected requests for listAuditEvents](B41.md#b41-listauditevents-errors) | Audit and search
1216 | [B41-listClusterAuditEvents-contract · Define request fixtures for listClusterAuditEvents](B41.md#b41-listclusterauditevents-contract) | Audit and search
1217 | [B41-listClusterAuditEvents-handler · Implement listClusterAuditEvents](B41.md#b41-listclusterauditevents-handler) | Audit and search
1218 | [B41-listClusterAuditEvents-errors · Verify rejected requests for listClusterAuditEvents](B41.md#b41-listclusterauditevents-errors) | Audit and search
1219 | [B41-search-contract · Define request fixtures for search](B41.md#b41-search-contract) | Audit and search
1220 | [B41-search-handler · Implement search](B41.md#b41-search-handler) | Audit and search
1221 | [B41-search-errors · Verify rejected requests for search](B41.md#b41-search-errors) | Audit and search
1226 | [B37-listMetricDescriptors-handler · Implement listMetricDescriptors](B37.md#b37-listmetricdescriptors-handler) | Metrics queries
1227 | [B37-listMetricDescriptors-errors · Verify rejected requests for listMetricDescriptors](B37.md#b37-listmetricdescriptors-errors) | Metrics queries
1228 | [B37-queryClusterMetrics-handler · Implement queryClusterMetrics](B37.md#b37-queryclustermetrics-handler) | Metrics queries
1229 | [B37-queryClusterMetrics-errors · Verify rejected requests for queryClusterMetrics](B37.md#b37-queryclustermetrics-errors) | Metrics queries
1230 | [B37-queryMetrics-handler · Implement queryMetrics](B37.md#b37-querymetrics-handler) | Metrics queries
1231 | [B37-queryMetrics-errors · Verify rejected requests for queryMetrics](B37.md#b37-querymetrics-errors) | Metrics queries
1232 | [B38-createDashboard-handler · Implement createDashboard](B38.md#b38-createdashboard-handler) | Saved dashboards
1233 | [B38-createDashboard-errors · Verify rejected requests for createDashboard](B38.md#b38-createdashboard-errors) | Saved dashboards
1234 | [B38-deleteDashboard-handler · Implement deleteDashboard](B38.md#b38-deletedashboard-handler) | Saved dashboards
1235 | [B38-deleteDashboard-errors · Verify rejected requests for deleteDashboard](B38.md#b38-deletedashboard-errors) | Saved dashboards
1236 | [B38-getDashboard-handler · Implement getDashboard](B38.md#b38-getdashboard-handler) | Saved dashboards
1237 | [B38-getDashboard-errors · Verify rejected requests for getDashboard](B38.md#b38-getdashboard-errors) | Saved dashboards
1238 | [B38-listDashboards-handler · Implement listDashboards](B38.md#b38-listdashboards-handler) | Saved dashboards
1239 | [B38-listDashboards-errors · Verify rejected requests for listDashboards](B38.md#b38-listdashboards-errors) | Saved dashboards
1240 | [B38-updateDashboard-handler · Implement updateDashboard](B38.md#b38-updatedashboard-handler) | Saved dashboards
1241 | [B38-updateDashboard-errors · Verify rejected requests for updateDashboard](B38.md#b38-updatedashboard-errors) | Saved dashboards
1242 | [B39-createAlertPolicy-handler · Implement createAlertPolicy](B39.md#b39-createalertpolicy-handler) | Alert rules
1243 | [B39-createAlertPolicy-errors · Verify rejected requests for createAlertPolicy](B39.md#b39-createalertpolicy-errors) | Alert rules
1244 | [B39-deleteAlertPolicy-handler · Implement deleteAlertPolicy](B39.md#b39-deletealertpolicy-handler) | Alert rules
1245 | [B39-deleteAlertPolicy-errors · Verify rejected requests for deleteAlertPolicy](B39.md#b39-deletealertpolicy-errors) | Alert rules
1246 | [B39-getAlertPolicy-handler · Implement getAlertPolicy](B39.md#b39-getalertpolicy-handler) | Alert rules
1247 | [B39-getAlertPolicy-errors · Verify rejected requests for getAlertPolicy](B39.md#b39-getalertpolicy-errors) | Alert rules
1248 | [B39-listAlertPolicies-handler · Implement listAlertPolicies](B39.md#b39-listalertpolicies-handler) | Alert rules
1249 | [B39-listAlertPolicies-errors · Verify rejected requests for listAlertPolicies](B39.md#b39-listalertpolicies-errors) | Alert rules
1250 | [B39-previewAlertPolicy-handler · Implement previewAlertPolicy](B39.md#b39-previewalertpolicy-handler) | Alert rules
1251 | [B39-previewAlertPolicy-errors · Verify rejected requests for previewAlertPolicy](B39.md#b39-previewalertpolicy-errors) | Alert rules
1252 | [B39-updateAlertPolicy-handler · Implement updateAlertPolicy](B39.md#b39-updatealertpolicy-handler) | Alert rules
1253 | [B39-updateAlertPolicy-errors · Verify rejected requests for updateAlertPolicy](B39.md#b39-updatealertpolicy-errors) | Alert rules
1254 | [B40-acknowledgeIncident-handler · Implement acknowledgeIncident](B40.md#b40-acknowledgeincident-handler) | Incident handling
1255 | [B40-acknowledgeIncident-errors · Verify rejected requests for acknowledgeIncident](B40.md#b40-acknowledgeincident-errors) | Incident handling
1256 | [B40-getIncident-handler · Implement getIncident](B40.md#b40-getincident-handler) | Incident handling
1257 | [B40-getIncident-errors · Verify rejected requests for getIncident](B40.md#b40-getincident-errors) | Incident handling
1258 | [B40-listClusterIncidents-handler · Implement listClusterIncidents](B40.md#b40-listclusterincidents-handler) | Incident handling
1259 | [B40-listClusterIncidents-errors · Verify rejected requests for listClusterIncidents](B40.md#b40-listclusterincidents-errors) | Incident handling
1260 | [B40-listIncidents-handler · Implement listIncidents](B40.md#b40-listincidents-handler) | Incident handling
1261 | [B40-listIncidents-errors · Verify rejected requests for listIncidents](B40.md#b40-listincidents-errors) | Incident handling
1262 | [U37-C15 · Render C15 Observability](U37.md#u37-c15) | Metrics queries
1263 | [I12-C15 · Exercise C15 Observability](I12.md#i12-c15) | Monitoring integration
1264 | [U37-C16 · Render C16 Observability · pick metrics](U37.md#u37-c16) | Metrics queries
1265 | [I12-C16 · Exercise C16 Observability · pick metrics](I12.md#i12-c16) | Monitoring integration
1266 | [U37-C17 · Render C17 Observability · custom range](U37.md#u37-c17) | Metrics queries
1267 | [I12-C17 · Exercise C17 Observability · custom range](I12.md#i12-c17) | Monitoring integration
1268 | [U37-C18 · Render C18 Observability · chart menu](U37.md#u37-c18) | Metrics queries
1269 | [I12-C18 · Exercise C18 Observability · chart menu](I12.md#i12-c18) | Monitoring integration
1270 | [U37-O1 · Render O1 Metrics explorer](U37.md#u37-o1) | Metrics queries
1271 | [I12-O1 · Exercise O1 Metrics explorer](I12.md#i12-o1) | Monitoring integration
1272 | [U37-O2 · Render O2 Pick a metric](U37.md#u37-o2) | Metrics queries
1273 | [I12-O2 · Exercise O2 Pick a metric](I12.md#i12-o2) | Monitoring integration
1274 | [U37-O3 · Render O3 Group by](U37.md#u37-o3) | Metrics queries
1275 | [I12-O3 · Exercise O3 Group by](I12.md#i12-o3) | Monitoring integration
1276 | [U37-O4 · Render O4 No data](U37.md#u37-o4) | Metrics queries
1277 | [I12-O4 · Exercise O4 No data](I12.md#i12-o4) | Monitoring integration
1278 | [U38-O17 · Render O17 Save to dashboard](U38.md#u38-o17) | Saved dashboards
1279 | [I12-O17 · Exercise O17 Save to dashboard](I12.md#i12-o17) | Monitoring integration
1280 | [U38-O18 · Render O18 Edit dashboard](U38.md#u38-o18) | Saved dashboards
1281 | [I12-O18 · Exercise O18 Edit dashboard](I12.md#i12-o18) | Monitoring integration
1282 | [U38-O19 · Render O19 Delete dashboard](U38.md#u38-o19) | Saved dashboards
1283 | [I12-O19 · Exercise O19 Delete dashboard](I12.md#i12-o19) | Monitoring integration
1284 | [U39-O20 · Render O20 Custom alert actions](U39.md#u39-o20) | Alert rules
1285 | [I12-O20 · Exercise O20 Custom alert actions](I12.md#i12-o20) | Monitoring integration
1286 | [U39-O21 · Render O21 Built-in alert actions](U39.md#u39-o21) | Alert rules
1287 | [I12-O21 · Exercise O21 Built-in alert actions](I12.md#i12-o21) | Monitoring integration
1288 | [U39-O22 · Render O22 Edit alert policy](U39.md#u39-o22) | Alert rules
1289 | [I12-O22 · Exercise O22 Edit alert policy](I12.md#i12-o22) | Monitoring integration
1290 | [U39-O23 · Render O23 Preview condition](U39.md#u39-o23) | Alert rules
1291 | [I12-O23 · Exercise O23 Preview condition](I12.md#i12-o23) | Monitoring integration
1292 | [U39-O24 · Render O24 Delete alert policy](U39.md#u39-o24) | Alert rules
1293 | [I12-O24 · Exercise O24 Delete alert policy](I12.md#i12-o24) | Monitoring integration
1294 | [U39-O6 · Render O6 Alerts · policies](U39.md#u39-o6) | Alert rules
1295 | [I12-O6 · Exercise O6 Alerts · policies](I12.md#i12-o6) | Monitoring integration
1296 | [U39-O7 · Render O7 Create alert policy](U39.md#u39-o7) | Alert rules
1297 | [I12-O7 · Exercise O7 Create alert policy](I12.md#i12-o7) | Monitoring integration
1298 | [U40-O25 · Render O25 Acknowledge incident](U40.md#u40-o25) | Incident handling
1299 | [I12-O25 · Exercise O25 Acknowledge incident](I12.md#i12-o25) | Monitoring integration
1300 | [U40-O5 · Render O5 Alerts · incidents](U40.md#u40-o5) | Incident handling
1301 | [I12-O5 · Exercise O5 Alerts · incidents](I12.md#i12-o5) | Monitoring integration
1302 | [U40-O8 · Render O8 Incident](U40.md#u40-o8) | Incident handling
1303 | [I12-O8 · Exercise O8 Incident](I12.md#i12-o8) | Monitoring integration
1304 | [I12-flow · Verify Monitoring integration](I12.md#i12-flow) | Monitoring integration
1305 | [U41-A22 · Render A22 Audit log](U41.md#u41-a22) | Audit and search
1306 | [I13-A22 · Exercise A22 Audit log](I13.md#i13-a22) | Audit integration
1307 | [U41-A72 · Render A72 Cluster audit event](U41.md#u41-a72) | Audit and search
1308 | [I13-A72 · Exercise A72 Cluster audit event](I13.md#i13-a72) | Audit integration
1309 | [U41-C24 · Render C24 Activity](U41.md#u41-c24) | Audit and search
1310 | [I13-C24 · Exercise C24 Activity](I13.md#i13-c24) | Audit integration
1311 | [U41-G10 · Render G10 Search](U41.md#u41-g10) | Audit and search
1312 | [I13-G10 · Exercise G10 Search](I13.md#i13-g10) | Audit integration
1313 | [U41-O26 · Render O26 Audit event details](U41.md#u41-o26) | Audit and search
1314 | [I13-O26 · Exercise O26 Audit event details](I13.md#i13-o26) | Audit integration
1315 | [U41-O9 · Render O9 Activity · time filter](U41.md#u41-o9) | Audit and search
1316 | [I13-O9 · Exercise O9 Activity · time filter](I13.md#i13-o9) | Audit integration
1317 | [I13-flow · Verify Audit integration](I13.md#i13-flow) | Audit integration
1318 | [R6-demo · Demonstrate v0.6.0](R6.md#r6-demo) | Feature complete
1319 | [R6-evidence · Check evidence for v0.6.0](R6.md#r6-evidence) | Feature complete
1320 | [R6-ship · Record approved release v0.6.0](R6.md#r6-ship) | Feature complete
