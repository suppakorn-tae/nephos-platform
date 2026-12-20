# v0.2.0 · First managed cluster

[Roadmap](../README.md)

Activate once on an empty cluster. Sign in locally and via OIDC, switch projects, revoke membership and lose quorum. Keep authorized reads working. Replay events and exercise both cancellation outcomes.

Order | Task | Package
---:|---|---
66 | [B01-getAuthConfig-contract · Define request fixtures for getAuthConfig](B01.md#b01-getauthconfig-contract) | Local sign-in and project list
67 | [B01-getSession-contract · Define request fixtures for getSession](B01.md#b01-getsession-contract) | Local sign-in and project list
68 | [B01-listProjects-contract · Define request fixtures for listProjects](B01.md#b01-listprojects-contract) | Local sign-in and project list
69 | [B01-login-contract · Define request fixtures for login](B01.md#b01-login-contract) | Local sign-in and project list
70 | [B01-logout-contract · Define request fixtures for logout](B01.md#b01-logout-contract) | Local sign-in and project list
71 | [N04-01 · Verify candidate descriptor](N04.md#n04-01) | Integrate the released Strata store
72 | [N04-02 · Update three pin files together](N04.md#n04-02) | Integrate the released Strata store
73 | [N04-03 · Read live GetState](N04.md#n04-03) | Integrate the released Strata store
74 | [N04-04 · Send Propose](N04.md#n04-04) | Integrate the released Strata store
75 | [N04-05 · WaitApplied after reconnect](N04.md#n04-05) | Integrate the released Strata store
76 | [N05-01 · Resolve current sessions and CSRF](N05.md#n05-01) | Guard mutations and sessions
77 | [N05-02 · Check project role at commit](N05.md#n05-02) | Guard mutations and sessions
78 | [N05-03 · Enforce x-write quorum policy](N05.md#n05-03) | Guard mutations and sessions
79 | [N05-04 · Fingerprint keyed requests](N05.md#n05-04) | Guard mutations and sessions
80 | [N05-05 · Store sanitized replay result atomically](N05.md#n05-05) | Guard mutations and sessions
81 | [N05-06 · Resolve replay before ETag after authorization](N05.md#n05-06) | Guard mutations and sessions
82 | [N05-07 · Implement dry-run boundary](N05.md#n05-07) | Guard mutations and sessions
83 | [N05-08 · Write audit records on mutations](N05.md#n05-08) | Guard mutations and sessions
84 | [B01-getAuthConfig-handler · Implement getAuthConfig](B01.md#b01-getauthconfig-handler) | Local sign-in and project list
85 | [B01-getAuthConfig-errors · Verify rejected requests for getAuthConfig](B01.md#b01-getauthconfig-errors) | Local sign-in and project list
86 | [B01-getSession-handler · Implement getSession](B01.md#b01-getsession-handler) | Local sign-in and project list
87 | [B01-getSession-errors · Verify rejected requests for getSession](B01.md#b01-getsession-errors) | Local sign-in and project list
88 | [B01-listProjects-handler · Implement listProjects](B01.md#b01-listprojects-handler) | Local sign-in and project list
89 | [B01-listProjects-errors · Verify rejected requests for listProjects](B01.md#b01-listprojects-errors) | Local sign-in and project list
90 | [B01-login-handler · Implement login](B01.md#b01-login-handler) | Local sign-in and project list
91 | [B01-login-errors · Verify rejected requests for login](B01.md#b01-login-errors) | Local sign-in and project list
92 | [B01-logout-handler · Implement logout](B01.md#b01-logout-handler) | Local sign-in and project list
93 | [B01-logout-errors · Verify rejected requests for logout](B01.md#b01-logout-errors) | Local sign-in and project list
94 | [U01-G1 · Render G1 Sign in](U01.md#u01-g1) | Local sign-in and project list
95 | [U01-G2 · Render G2 Sign in · errors](U01.md#u01-g2) | Local sign-in and project list
96 | [U01-G3 · Render G3 Projects](U01.md#u01-g3) | Local sign-in and project list
97 | [B02-finishOidc-contract · Define request fixtures for finishOidc](B02.md#b02-finishoidc-contract) | OIDC and SSO configuration
98 | [B02-finishOidc-handler · Implement finishOidc](B02.md#b02-finishoidc-handler) | OIDC and SSO configuration
99 | [B02-finishOidc-errors · Verify rejected requests for finishOidc](B02.md#b02-finishoidc-errors) | OIDC and SSO configuration
100 | [B02-getSsoConfig-contract · Define request fixtures for getSsoConfig](B02.md#b02-getssoconfig-contract) | OIDC and SSO configuration
101 | [B02-getSsoConfig-handler · Implement getSsoConfig](B02.md#b02-getssoconfig-handler) | OIDC and SSO configuration
102 | [B02-getSsoConfig-errors · Verify rejected requests for getSsoConfig](B02.md#b02-getssoconfig-errors) | OIDC and SSO configuration
103 | [B02-setSsoConfig-contract · Define request fixtures for setSsoConfig](B02.md#b02-setssoconfig-contract) | OIDC and SSO configuration
104 | [B02-setSsoConfig-handler · Implement setSsoConfig](B02.md#b02-setssoconfig-handler) | OIDC and SSO configuration
105 | [B02-setSsoConfig-errors · Verify rejected requests for setSsoConfig](B02.md#b02-setssoconfig-errors) | OIDC and SSO configuration
106 | [B02-startOidc-contract · Define request fixtures for startOidc](B02.md#b02-startoidc-contract) | OIDC and SSO configuration
107 | [B02-startOidc-handler · Implement startOidc](B02.md#b02-startoidc-handler) | OIDC and SSO configuration
108 | [B02-startOidc-errors · Verify rejected requests for startOidc](B02.md#b02-startoidc-errors) | OIDC and SSO configuration
109 | [B03-changeMyPassword-contract · Define request fixtures for changeMyPassword](B03.md#b03-changemypassword-contract) | Profile and SSH keys
110 | [B03-changeMyPassword-handler · Implement changeMyPassword](B03.md#b03-changemypassword-handler) | Profile and SSH keys
111 | [B03-changeMyPassword-errors · Verify rejected requests for changeMyPassword](B03.md#b03-changemypassword-errors) | Profile and SSH keys
112 | [B03-createSshKey-contract · Define request fixtures for createSshKey](B03.md#b03-createsshkey-contract) | Profile and SSH keys
113 | [B03-createSshKey-handler · Implement createSshKey](B03.md#b03-createsshkey-handler) | Profile and SSH keys
114 | [B03-createSshKey-errors · Verify rejected requests for createSshKey](B03.md#b03-createsshkey-errors) | Profile and SSH keys
115 | [B03-deleteSshKey-contract · Define request fixtures for deleteSshKey](B03.md#b03-deletesshkey-contract) | Profile and SSH keys
116 | [B03-deleteSshKey-handler · Implement deleteSshKey](B03.md#b03-deletesshkey-handler) | Profile and SSH keys
117 | [B03-deleteSshKey-errors · Verify rejected requests for deleteSshKey](B03.md#b03-deletesshkey-errors) | Profile and SSH keys
118 | [B03-getMe-contract · Define request fixtures for getMe](B03.md#b03-getme-contract) | Profile and SSH keys
119 | [B03-getMe-handler · Implement getMe](B03.md#b03-getme-handler) | Profile and SSH keys
120 | [B03-getMe-errors · Verify rejected requests for getMe](B03.md#b03-getme-errors) | Profile and SSH keys
121 | [B03-getSshKey-contract · Define request fixtures for getSshKey](B03.md#b03-getsshkey-contract) | Profile and SSH keys
122 | [B03-getSshKey-handler · Implement getSshKey](B03.md#b03-getsshkey-handler) | Profile and SSH keys
123 | [B03-getSshKey-errors · Verify rejected requests for getSshKey](B03.md#b03-getsshkey-errors) | Profile and SSH keys
124 | [B03-listSshKeys-contract · Define request fixtures for listSshKeys](B03.md#b03-listsshkeys-contract) | Profile and SSH keys
125 | [B03-listSshKeys-handler · Implement listSshKeys](B03.md#b03-listsshkeys-handler) | Profile and SSH keys
126 | [B03-listSshKeys-errors · Verify rejected requests for listSshKeys](B03.md#b03-listsshkeys-errors) | Profile and SSH keys
127 | [B03-updateMe-contract · Define request fixtures for updateMe](B03.md#b03-updateme-contract) | Profile and SSH keys
128 | [B03-updateMe-handler · Implement updateMe](B03.md#b03-updateme-handler) | Profile and SSH keys
129 | [B03-updateMe-errors · Verify rejected requests for updateMe](B03.md#b03-updateme-errors) | Profile and SSH keys
130 | [B04-createUser-contract · Define request fixtures for createUser](B04.md#b04-createuser-contract) | Local user administration
131 | [B04-createUser-handler · Implement createUser](B04.md#b04-createuser-handler) | Local user administration
132 | [B04-createUser-errors · Verify rejected requests for createUser](B04.md#b04-createuser-errors) | Local user administration
133 | [B04-deleteUser-contract · Define request fixtures for deleteUser](B04.md#b04-deleteuser-contract) | Local user administration
134 | [B04-deleteUser-handler · Implement deleteUser](B04.md#b04-deleteuser-handler) | Local user administration
135 | [B04-deleteUser-errors · Verify rejected requests for deleteUser](B04.md#b04-deleteuser-errors) | Local user administration
136 | [B04-getUser-contract · Define request fixtures for getUser](B04.md#b04-getuser-contract) | Local user administration
137 | [B04-getUser-handler · Implement getUser](B04.md#b04-getuser-handler) | Local user administration
138 | [B04-getUser-errors · Verify rejected requests for getUser](B04.md#b04-getuser-errors) | Local user administration
139 | [B04-listUsers-contract · Define request fixtures for listUsers](B04.md#b04-listusers-contract) | Local user administration
140 | [B04-listUsers-handler · Implement listUsers](B04.md#b04-listusers-handler) | Local user administration
141 | [B04-listUsers-errors · Verify rejected requests for listUsers](B04.md#b04-listusers-errors) | Local user administration
142 | [B04-resetUserPassword-contract · Define request fixtures for resetUserPassword](B04.md#b04-resetuserpassword-contract) | Local user administration
143 | [B04-resetUserPassword-handler · Implement resetUserPassword](B04.md#b04-resetuserpassword-handler) | Local user administration
144 | [B04-resetUserPassword-errors · Verify rejected requests for resetUserPassword](B04.md#b04-resetuserpassword-errors) | Local user administration
145 | [B04-searchAccounts-contract · Define request fixtures for searchAccounts](B04.md#b04-searchaccounts-contract) | Local user administration
146 | [B04-searchAccounts-handler · Implement searchAccounts](B04.md#b04-searchaccounts-handler) | Local user administration
147 | [B04-searchAccounts-errors · Verify rejected requests for searchAccounts](B04.md#b04-searchaccounts-errors) | Local user administration
148 | [B04-updateUser-contract · Define request fixtures for updateUser](B04.md#b04-updateuser-contract) | Local user administration
149 | [B04-updateUser-handler · Implement updateUser](B04.md#b04-updateuser-handler) | Local user administration
150 | [B04-updateUser-errors · Verify rejected requests for updateUser](B04.md#b04-updateuser-errors) | Local user administration
151 | [B05-createProject-contract · Define request fixtures for createProject](B05.md#b05-createproject-contract) | Project lifecycle
152 | [B05-createProject-handler · Implement createProject](B05.md#b05-createproject-handler) | Project lifecycle
153 | [B05-createProject-errors · Verify rejected requests for createProject](B05.md#b05-createproject-errors) | Project lifecycle
154 | [B05-deleteProject-contract · Define request fixtures for deleteProject](B05.md#b05-deleteproject-contract) | Project lifecycle
155 | [B05-deleteProject-handler · Implement deleteProject](B05.md#b05-deleteproject-handler) | Project lifecycle
156 | [B05-deleteProject-errors · Verify rejected requests for deleteProject](B05.md#b05-deleteproject-errors) | Project lifecycle
157 | [B05-getProject-contract · Define request fixtures for getProject](B05.md#b05-getproject-contract) | Project lifecycle
158 | [B05-getProject-handler · Implement getProject](B05.md#b05-getproject-handler) | Project lifecycle
159 | [B05-getProject-errors · Verify rejected requests for getProject](B05.md#b05-getproject-errors) | Project lifecycle
160 | [B05-getProjectSummary-contract · Define request fixtures for getProjectSummary](B05.md#b05-getprojectsummary-contract) | Project lifecycle
161 | [B05-getProjectSummary-handler · Implement getProjectSummary](B05.md#b05-getprojectsummary-handler) | Project lifecycle
162 | [B05-getProjectSummary-errors · Verify rejected requests for getProjectSummary](B05.md#b05-getprojectsummary-errors) | Project lifecycle
163 | [B05-listAllProjects-contract · Define request fixtures for listAllProjects](B05.md#b05-listallprojects-contract) | Project lifecycle
164 | [B05-listAllProjects-handler · Implement listAllProjects](B05.md#b05-listallprojects-handler) | Project lifecycle
165 | [B05-listAllProjects-errors · Verify rejected requests for listAllProjects](B05.md#b05-listallprojects-errors) | Project lifecycle
166 | [B05-updateProject-contract · Define request fixtures for updateProject](B05.md#b05-updateproject-contract) | Project lifecycle
167 | [B05-updateProject-handler · Implement updateProject](B05.md#b05-updateproject-handler) | Project lifecycle
168 | [B05-updateProject-errors · Verify rejected requests for updateProject](B05.md#b05-updateproject-errors) | Project lifecycle
169 | [B06-addMember-contract · Define request fixtures for addMember](B06.md#b06-addmember-contract) | Membership
170 | [B06-addMember-handler · Implement addMember](B06.md#b06-addmember-handler) | Membership
171 | [B06-addMember-errors · Verify rejected requests for addMember](B06.md#b06-addmember-errors) | Membership
172 | [B06-changeMemberRole-contract · Define request fixtures for changeMemberRole](B06.md#b06-changememberrole-contract) | Membership
173 | [B06-changeMemberRole-handler · Implement changeMemberRole](B06.md#b06-changememberrole-handler) | Membership
174 | [B06-changeMemberRole-errors · Verify rejected requests for changeMemberRole](B06.md#b06-changememberrole-errors) | Membership
175 | [B06-listMembers-contract · Define request fixtures for listMembers](B06.md#b06-listmembers-contract) | Membership
176 | [B06-listMembers-handler · Implement listMembers](B06.md#b06-listmembers-handler) | Membership
177 | [B06-listMembers-errors · Verify rejected requests for listMembers](B06.md#b06-listmembers-errors) | Membership
178 | [B06-removeMember-contract · Define request fixtures for removeMember](B06.md#b06-removemember-contract) | Membership
179 | [B06-removeMember-handler · Implement removeMember](B06.md#b06-removemember-handler) | Membership
180 | [B06-removeMember-errors · Verify rejected requests for removeMember](B06.md#b06-removemember-errors) | Membership
181 | [B07-getQuotaDefaults-contract · Define request fixtures for getQuotaDefaults](B07.md#b07-getquotadefaults-contract) | Quota policy
182 | [B07-getQuotaDefaults-handler · Implement getQuotaDefaults](B07.md#b07-getquotadefaults-handler) | Quota policy
183 | [B07-getQuotaDefaults-errors · Verify rejected requests for getQuotaDefaults](B07.md#b07-getquotadefaults-errors) | Quota policy
184 | [B07-getQuotas-contract · Define request fixtures for getQuotas](B07.md#b07-getquotas-contract) | Quota policy
185 | [B07-getQuotas-handler · Implement getQuotas](B07.md#b07-getquotas-handler) | Quota policy
186 | [B07-getQuotas-errors · Verify rejected requests for getQuotas](B07.md#b07-getquotas-errors) | Quota policy
187 | [B07-setQuotaDefaults-contract · Define request fixtures for setQuotaDefaults](B07.md#b07-setquotadefaults-contract) | Quota policy
188 | [B07-setQuotaDefaults-handler · Implement setQuotaDefaults](B07.md#b07-setquotadefaults-handler) | Quota policy
189 | [B07-setQuotaDefaults-errors · Verify rejected requests for setQuotaDefaults](B07.md#b07-setquotadefaults-errors) | Quota policy
190 | [B07-setQuotas-contract · Define request fixtures for setQuotas](B07.md#b07-setquotas-contract) | Quota policy
191 | [B07-setQuotas-handler · Implement setQuotas](B07.md#b07-setquotas-handler) | Quota policy
192 | [B07-setQuotas-errors · Verify rejected requests for setQuotas](B07.md#b07-setquotas-errors) | Quota policy
193 | [B08-cancelOperation-contract · Define request fixtures for cancelOperation](B08.md#b08-canceloperation-contract) | Operations
194 | [B08-getOperation-contract · Define request fixtures for getOperation](B08.md#b08-getoperation-contract) | Operations
195 | [B08-listOperations-contract · Define request fixtures for listOperations](B08.md#b08-listoperations-contract) | Operations
196 | [B08-waitOperation-contract · Define request fixtures for waitOperation](B08.md#b08-waitoperation-contract) | Operations
197 | [B09-listNotifications-contract · Define request fixtures for listNotifications](B09.md#b09-listnotifications-contract) | Notifications and event stream
198 | [B09-listNotifications-handler · Implement listNotifications](B09.md#b09-listnotifications-handler) | Notifications and event stream
199 | [B09-listNotifications-errors · Verify rejected requests for listNotifications](B09.md#b09-listnotifications-errors) | Notifications and event stream
200 | [B09-markNotificationsRead-contract · Define request fixtures for markNotificationsRead](B09.md#b09-marknotificationsread-contract) | Notifications and event stream
201 | [B09-markNotificationsRead-handler · Implement markNotificationsRead](B09.md#b09-marknotificationsread-handler) | Notifications and event stream
202 | [B09-markNotificationsRead-errors · Verify rejected requests for markNotificationsRead](B09.md#b09-marknotificationsread-errors) | Notifications and event stream
203 | [B09-streamEvents-contract · Define request fixtures for streamEvents](B09.md#b09-streamevents-contract) | Notifications and event stream
204 | [B09-streamEvents-handler · Implement streamEvents](B09.md#b09-streamevents-handler) | Notifications and event stream
205 | [B09-streamEvents-errors · Verify rejected requests for streamEvents](B09.md#b09-streamevents-errors) | Notifications and event stream
206 | [B10-getClusterConfig-contract · Define request fixtures for getClusterConfig](B10.md#b10-getclusterconfig-contract) | Cluster status and settings
207 | [B10-getClusterOverview-contract · Define request fixtures for getClusterOverview](B10.md#b10-getclusteroverview-contract) | Cluster status and settings
208 | [B10-getClusterStatus-contract · Define request fixtures for getClusterStatus](B10.md#b10-getclusterstatus-contract) | Cluster status and settings
209 | [B10-getSettings-contract · Define request fixtures for getSettings](B10.md#b10-getsettings-contract) | Cluster status and settings
210 | [B10-updateClusterConfig-contract · Define request fixtures for updateClusterConfig](B10.md#b10-updateclusterconfig-contract) | Cluster status and settings
211 | [B10-updateSettings-contract · Define request fixtures for updateSettings](B10.md#b10-updatesettings-contract) | Cluster status and settings
216 | [N07-01 · Bundle export into axum](N07.md#n07-01) | Serve the managed dashboard
217 | [N07-02 · Validate return destinations](N07.md#n07-02) | Serve the managed dashboard
218 | [N07-03 · Preserve project, id and tab](N07.md#n07-03) | Serve the managed dashboard
219 | [N07-04 · Reset project state](N07.md#n07-04) | Serve the managed dashboard
220 | [I01-G1 · Exercise G1 Sign in](I01.md#i01-g1) | Session and shell integration
221 | [I01-G2 · Exercise G2 Sign in · errors](I01.md#i01-g2) | Session and shell integration
222 | [I01-G3 · Exercise G3 Projects](I01.md#i01-g3) | Session and shell integration
223 | [B10-getClusterConfig-handler · Implement getClusterConfig](B10.md#b10-getclusterconfig-handler) | Cluster status and settings
224 | [B10-getClusterConfig-errors · Verify rejected requests for getClusterConfig](B10.md#b10-getclusterconfig-errors) | Cluster status and settings
225 | [B10-getClusterOverview-handler · Implement getClusterOverview](B10.md#b10-getclusteroverview-handler) | Cluster status and settings
226 | [B10-getClusterOverview-errors · Verify rejected requests for getClusterOverview](B10.md#b10-getclusteroverview-errors) | Cluster status and settings
227 | [B10-getClusterStatus-handler · Implement getClusterStatus](B10.md#b10-getclusterstatus-handler) | Cluster status and settings
228 | [B10-getClusterStatus-errors · Verify rejected requests for getClusterStatus](B10.md#b10-getclusterstatus-errors) | Cluster status and settings
229 | [B10-getSettings-handler · Implement getSettings](B10.md#b10-getsettings-handler) | Cluster status and settings
230 | [B10-getSettings-errors · Verify rejected requests for getSettings](B10.md#b10-getsettings-errors) | Cluster status and settings
231 | [B10-updateClusterConfig-handler · Implement updateClusterConfig](B10.md#b10-updateclusterconfig-handler) | Cluster status and settings
232 | [B10-updateClusterConfig-errors · Verify rejected requests for updateClusterConfig](B10.md#b10-updateclusterconfig-errors) | Cluster status and settings
233 | [B10-updateSettings-handler · Implement updateSettings](B10.md#b10-updatesettings-handler) | Cluster status and settings
234 | [B10-updateSettings-errors · Verify rejected requests for updateSettings](B10.md#b10-updatesettings-errors) | Cluster status and settings
244 | [N06-01 · Persist queued jobs with desired changes](N06.md#n06-01) | Reconcile queued operations
245 | [N06-02 · Claim by committed version](N06.md#n06-02) | Reconcile queued operations
246 | [N06-03 · Cancel unattempted jobs](N06.md#n06-03) | Reconcile queued operations
247 | [N06-04 · Undo pending reservations](N06.md#n06-04) | Reconcile queued operations
248 | [N06-05 · Dispatch using operation ID and generation](N06.md#n06-05) | Reconcile queued operations
249 | [N06-06 · Reconcile after restart](N06.md#n06-06) | Reconcile queued operations
250 | [N06-07 · Expire stale observations](N06.md#n06-07) | Reconcile queued operations
251 | [B08-cancelOperation-handler · Implement cancelOperation](B08.md#b08-canceloperation-handler) | Operations
252 | [B08-cancelOperation-errors · Verify rejected requests for cancelOperation](B08.md#b08-canceloperation-errors) | Operations
253 | [B08-getOperation-handler · Implement getOperation](B08.md#b08-getoperation-handler) | Operations
254 | [B08-getOperation-errors · Verify rejected requests for getOperation](B08.md#b08-getoperation-errors) | Operations
255 | [B08-listOperations-handler · Implement listOperations](B08.md#b08-listoperations-handler) | Operations
256 | [B08-listOperations-errors · Verify rejected requests for listOperations](B08.md#b08-listoperations-errors) | Operations
257 | [B08-waitOperation-handler · Implement waitOperation](B08.md#b08-waitoperation-handler) | Operations
258 | [B08-waitOperation-errors · Verify rejected requests for waitOperation](B08.md#b08-waitoperation-errors) | Operations
259 | [U02-A13 · Render A13 Sign-in](U02.md#u02-a13) | OIDC and SSO configuration
260 | [I02-A13 · Exercise A13 Sign-in](I02.md#i02-a13) | Identity integration
261 | [U02-A54 · Render A54 SSO configuration error](U02.md#u02-a54) | OIDC and SSO configuration
262 | [I02-A54 · Exercise A54 SSO configuration error](I02.md#i02-a54) | Identity integration
263 | [U03-G13 · Render G13 Account menu](U03.md#u03-g13) | Profile and SSH keys
264 | [I02-G13 · Exercise G13 Account menu](I02.md#i02-g13) | Identity integration
265 | [U03-G14 · Render G14 Profile](U03.md#u03-g14) | Profile and SSH keys
266 | [I02-G14 · Exercise G14 Profile](I02.md#i02-g14) | Identity integration
267 | [U03-G15 · Render G15 SSH keys](U03.md#u03-g15) | Profile and SSH keys
268 | [I02-G15 · Exercise G15 SSH keys](I02.md#i02-g15) | Identity integration
269 | [U03-G16 · Render G16 Add SSH key](U03.md#u03-g16) | Profile and SSH keys
270 | [I02-G16 · Exercise G16 Add SSH key](I02.md#i02-g16) | Identity integration
271 | [U03-G18 · Render G18 Change password](U03.md#u03-g18) | Profile and SSH keys
272 | [I02-G18 · Exercise G18 Change password](I02.md#i02-g18) | Identity integration
273 | [U03-G19 · Render G19 Password mismatch](U03.md#u03-g19) | Profile and SSH keys
274 | [I02-G19 · Exercise G19 Password mismatch](I02.md#i02-g19) | Identity integration
275 | [U03-G20 · Render G20 SSH key details](U03.md#u03-g20) | Profile and SSH keys
276 | [I02-G20 · Exercise G20 SSH key details](I02.md#i02-g20) | Identity integration
277 | [U03-G21 · Render G21 Remove SSH key](U03.md#u03-g21) | Profile and SSH keys
278 | [I02-G21 · Exercise G21 Remove SSH key](I02.md#i02-g21) | Identity integration
279 | [U03-G27 · Render G27 SSH key actions](U03.md#u03-g27) | Profile and SSH keys
280 | [I02-G27 · Exercise G27 SSH key actions](I02.md#i02-g27) | Identity integration
281 | [U04-A11 · Render A11 Users](U04.md#u04-a11) | Local user administration
282 | [I02-A11 · Exercise A11 Users](I02.md#i02-a11) | Identity integration
283 | [U04-A12 · Render A12 Edit user](U04.md#u04-a12) | Local user administration
284 | [I02-A12 · Exercise A12 Edit user](I02.md#i02-a12) | Identity integration
285 | [U04-A49 · Render A49 Local user actions](U04.md#u04-a49) | Local user administration
286 | [I02-A49 · Exercise A49 Local user actions](I02.md#i02-a49) | Identity integration
287 | [U04-A50 · Render A50 Create local user](U04.md#u04-a50) | Local user administration
288 | [I02-A50 · Exercise A50 Create local user](I02.md#i02-a50) | Identity integration
289 | [U04-A51 · Render A51 Reset local password](U04.md#u04-a51) | Local user administration
290 | [I02-A51 · Exercise A51 Reset local password](I02.md#i02-a51) | Identity integration
291 | [U04-A52 · Render A52 Disable account](U04.md#u04-a52) | Local user administration
292 | [I02-A52 · Exercise A52 Disable account](I02.md#i02-a52) | Identity integration
293 | [U04-A53 · Render A53 Delete local account](U04.md#u04-a53) | Local user administration
294 | [I02-A53 · Exercise A53 Delete local account](I02.md#i02-a53) | Identity integration
295 | [I02-flow · Verify Identity integration](I02.md#i02-flow) | Identity integration
296 | [U05-A14 · Render A14 Projects](U05.md#u05-a14) | Project lifecycle
297 | [I03-A14 · Exercise A14 Projects](I03.md#i03-a14) | Project access integration
298 | [U05-G17 · Render G17 Dashboard · read-only](U05.md#u05-g17) | Project lifecycle
299 | [I03-G17 · Exercise G17 Dashboard · read-only](I03.md#i03-g17) | Project access integration
300 | [U05-G22 · Render G22 Project name unavailable](U05.md#u05-g22) | Project lifecycle
301 | [I03-G22 · Exercise G22 Project name unavailable](I03.md#i03-g22) | Project access integration
302 | [U05-G4 · Render G4 Create project](U05.md#u05-g4) | Project lifecycle
303 | [I03-G4 · Exercise G4 Create project](I03.md#i03-g4) | Project access integration
304 | [U05-G5 · Render G5 Projects · over limit](U05.md#u05-g5) | Project lifecycle
305 | [I03-G5 · Exercise G5 Projects · over limit](I03.md#i03-g5) | Project access integration
306 | [U05-G6 · Render G6 Project dashboard](U05.md#u05-g6) | Project lifecycle
307 | [I03-G6 · Exercise G6 Project dashboard](I03.md#i03-g6) | Project access integration
308 | [U05-G9 · Render G9 Project switcher](U05.md#u05-g9) | Project lifecycle
309 | [I03-G9 · Exercise G9 Project switcher](I03.md#i03-g9) | Project access integration
310 | [U05-O15 · Render O15 Project settings](U05.md#u05-o15) | Project lifecycle
311 | [I03-O15 · Exercise O15 Project settings](I03.md#i03-o15) | Project access integration
312 | [U05-O16 · Render O16 Delete project](U05.md#u05-o16) | Project lifecycle
313 | [I03-O16 · Exercise O16 Delete project](I03.md#i03-o16) | Project access integration
314 | [U05-O30 · Render O30 Project still in use](U05.md#u05-o30) | Project lifecycle
315 | [I03-O30 · Exercise O30 Project still in use](I03.md#i03-o30) | Project access integration
316 | [U06-O10 · Render O10 Members](U06.md#u06-o10) | Membership
317 | [I03-O10 · Exercise O10 Members](I03.md#i03-o10) | Project access integration
318 | [U06-O11 · Render O11 Add member](U06.md#u06-o11) | Membership
319 | [I03-O11 · Exercise O11 Add member](I03.md#i03-o11) | Project access integration
320 | [U06-O12 · Render O12 Change role](U06.md#u06-o12) | Membership
321 | [I03-O12 · Exercise O12 Change role](I03.md#i03-o12) | Project access integration
322 | [U06-O27 · Render O27 Member actions](U06.md#u06-o27) | Membership
323 | [I03-O27 · Exercise O27 Member actions](I03.md#i03-o27) | Project access integration
324 | [U06-O28 · Render O28 Remove member](U06.md#u06-o28) | Membership
325 | [I03-O28 · Exercise O28 Remove member](I03.md#i03-o28) | Project access integration
326 | [U06-O29 · Render O29 Last owner](U06.md#u06-o29) | Membership
327 | [I03-O29 · Exercise O29 Last owner](I03.md#i03-o29) | Project access integration
328 | [U07-A55 · Render A55 Default quotas](U07.md#u07-a55) | Quota policy
329 | [I03-A55 · Exercise A55 Default quotas](I03.md#i03-a55) | Project access integration
330 | [U07-O13 · Render O13 Quotas](U07.md#u07-o13) | Quota policy
331 | [I03-O13 · Exercise O13 Quotas](I03.md#i03-o13) | Project access integration
332 | [U07-O14 · Render O14 Edit quotas](U07.md#u07-o14) | Quota policy
333 | [I03-O14 · Exercise O14 Edit quotas](I03.md#i03-o14) | Project access integration
334 | [I03-flow · Verify Project access integration](I03.md#i03-flow) | Project access integration
335 | [U08-G23 · Render G23 Project operations](U08.md#u08-g23) | Operations
336 | [I04-G23 · Exercise G23 Project operations](I04.md#i04-g23) | Control plane integration
337 | [U08-G24 · Render G24 Cancel queued operation](U08.md#u08-g24) | Operations
338 | [I04-G24 · Exercise G24 Cancel queued operation](I04.md#i04-g24) | Control plane integration
339 | [U08-G25 · Render G25 Cancellation refused](U08.md#u08-g25) | Operations
340 | [I04-G25 · Exercise G25 Cancellation refused](I04.md#i04-g25) | Control plane integration
341 | [U08-G26 · Render G26 Operation complete](U08.md#u08-g26) | Operations
342 | [I04-G26 · Exercise G26 Operation complete](I04.md#i04-g26) | Control plane integration
343 | [U08-G28 · Render G28 No active operations](U08.md#u08-g28) | Operations
344 | [I04-G28 · Exercise G28 No active operations](I04.md#i04-g28) | Control plane integration
345 | [U09-G11 · Render G11 Notifications](U09.md#u09-g11) | Notifications and event stream
346 | [I04-G11 · Exercise G11 Notifications](I04.md#i04-g11) | Control plane integration
347 | [U10-A1 · Render A1 Overview](U10.md#u10-a1) | Cluster status and settings
348 | [I04-A1 · Exercise A1 Overview](I04.md#i04-a1) | Control plane integration
349 | [U10-A10 · Render A10 Placement](U10.md#u10-a10) | Cluster status and settings
350 | [I04-A10 · Exercise A10 Placement](I04.md#i04-a10) | Control plane integration
351 | [U10-A2 · Render A2 Cluster menu](U10.md#u10-a2) | Cluster status and settings
352 | [I04-A2 · Exercise A2 Cluster menu](I04.md#i04-a2) | Control plane integration
353 | [U10-A48 · Render A48 Unsafe lease timing](U10.md#u10-a48) | Cluster status and settings
354 | [I04-A48 · Exercise A48 Unsafe lease timing](I04.md#i04-a48) | Control plane integration
355 | [U10-A9 · Render A9 Cluster settings](U10.md#u10-a9) | Cluster status and settings
356 | [I04-A9 · Exercise A9 Cluster settings](I04.md#i04-a9) | Control plane integration
357 | [U10-T17 · Render T17 Cluster status](U10.md#u10-t17) | Cluster status and settings
358 | [I04-T17 · Exercise T17 Cluster status](I04.md#i04-t17) | Control plane integration
359 | [U10-T18 · Render T18 Control plane recovery](U10.md#u10-t18) | Cluster status and settings
360 | [I04-T18 · Exercise T18 Control plane recovery](I04.md#i04-t18) | Control plane integration
361 | [I04-flow · Verify Control plane integration](I04.md#i04-flow) | Control plane integration
362 | [U11-G12 · Render G12 Help menu](U11.md#u11-g12) | Navigation and shared states
363 | [I01-G12 · Exercise G12 Help menu](I01.md#i01-g12) | Session and shell integration
364 | [U11-G7 · Render G7 Services menu](U11.md#u11-g7) | Navigation and shared states
365 | [I01-G7 · Exercise G7 Services menu](I01.md#i01-g7) | Session and shell integration
366 | [U11-G8 · Render G8 Services menu · search](U11.md#u11-g8) | Navigation and shared states
367 | [I01-G8 · Exercise G8 Services menu · search](I01.md#i01-g8) | Session and shell integration
368 | [U11-T1 · Render T1 Side menu · rail (default)](U11.md#u11-t1) | Navigation and shared states
369 | [I01-T1 · Exercise T1 Side menu · rail (default)](I01.md#i01-t1) | Session and shell integration
370 | [U11-T10 · Render T10 Load error](U11.md#u11-t10) | Navigation and shared states
371 | [I01-T10 · Exercise T10 Load error](I01.md#i01-t10) | Session and shell integration
372 | [U11-T11 · Render T11 No permission](U11.md#u11-t11) | Navigation and shared states
373 | [I01-T11 · Exercise T11 No permission](I01.md#i01-t11) | Session and shell integration
374 | [U11-T12 · Render T12 Not found](U11.md#u11-t12) | Navigation and shared states
375 | [I01-T12 · Exercise T12 Not found](I01.md#i01-t12) | Session and shell integration
376 | [U11-T13 · Render T13 Signed out](U11.md#u11-t13) | Navigation and shared states
377 | [I01-T13 · Exercise T13 Signed out](I01.md#i01-t13) | Session and shell integration
378 | [U11-T14 · Render T14 Toasts](U11.md#u11-t14) | Navigation and shared states
379 | [I01-T14 · Exercise T14 Toasts](I01.md#i01-t14) | Session and shell integration
380 | [U11-T15 · Render T15 Unsaved changes](U11.md#u11-t15) | Navigation and shared states
381 | [I01-T15 · Exercise T15 Unsaved changes](I01.md#i01-t15) | Session and shell integration
382 | [U11-T16 · Render T16 Keyboard shortcuts](U11.md#u11-t16) | Navigation and shared states
383 | [I01-T16 · Exercise T16 Keyboard shortcuts](I01.md#i01-t16) | Session and shell integration
384 | [U11-T2 · Render T2 Side menu · hover](U11.md#u11-t2) | Navigation and shared states
385 | [I01-T2 · Exercise T2 Side menu · hover](I01.md#i01-t2) | Session and shell integration
386 | [U11-T3 · Render T3 Side menu · pin](U11.md#u11-t3) | Navigation and shared states
387 | [I01-T3 · Exercise T3 Side menu · pin](I01.md#i01-t3) | Session and shell integration
388 | [U11-T4 · Render T4 Side menu · pinned](U11.md#u11-t4) | Navigation and shared states
389 | [I01-T4 · Exercise T4 Side menu · pinned](I01.md#i01-t4) | Session and shell integration
390 | [U11-T5 · Render T5 Side menu · another service](U11.md#u11-t5) | Navigation and shared states
391 | [I01-T5 · Exercise T5 Side menu · another service](I01.md#i01-t5) | Session and shell integration
392 | [U11-T6 · Render T6 Side menu · project level](U11.md#u11-t6) | Navigation and shared states
393 | [I01-T6 · Exercise T6 Side menu · project level](I01.md#i01-t6) | Session and shell integration
394 | [U11-T7 · Render T7 Loading](U11.md#u11-t7) | Navigation and shared states
395 | [I01-T7 · Exercise T7 Loading](I01.md#i01-t7) | Session and shell integration
396 | [U11-T8 · Render T8 Empty · first Orb](U11.md#u11-t8) | Navigation and shared states
397 | [I01-T8 · Exercise T8 Empty · first Orb](I01.md#i01-t8) | Session and shell integration
398 | [U11-T9 · Render T9 No results](U11.md#u11-t9) | Navigation and shared states
399 | [I01-T9 · Exercise T9 No results](I01.md#i01-t9) | Session and shell integration
400 | [I01-flow · Verify Session and shell integration](I01.md#i01-flow) | Session and shell integration
401 | [R2-demo · Demonstrate v0.2.0](R2.md#r2-demo) | First managed cluster
402 | [R2-evidence · Check evidence for v0.2.0](R2.md#r2-evidence) | First managed cluster
403 | [R2-ship · Record approved release v0.2.0](R2.md#r2-ship) | First managed cluster
