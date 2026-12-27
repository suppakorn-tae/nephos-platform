# MVP 1 user flows

The tables transcribe the source diagrams and include the required handoffs for accepted writes. A dash indicates an unlabeled connection. Use the [transition contracts](transitions.md) for shared tab views, inherited screen states and later milestones.

## Flow 1

[1 · Overview](01-overview.png)

From | Label | To
---|---|---
Open Nephos | — | G1 Sign in · password or SSO
G1 Sign in · password or SSO | Success | G3 Projects · all memberships, no selection
G3 Projects · all memberships, no selection | Select a project | G6 Project dashboard · usage, Orbs, health, activity
G3 Projects · all memberships, no selection | Empty | No projects yet · create one, or ask to be added
No projects yet · create one, or ask to be added | — | 2 · Sign-in and accounts
G6 Project dashboard · usage, Orbs, health, activity | — | C1 Orbs · list, create, open one
G6 Project dashboard · usage, Orbs, health, activity | — | N1–N12 Networking · VPCs, security groups, IPs, DNS
G6 Project dashboard · usage, Orbs, health, activity | — | O10–O16 Members, quotas, settings · owners add people, change caps
G6 Project dashboard · usage, Orbs, health, activity | — | S1 O1–O9 Storage and monitoring · volumes, snapshots, charts, alerts
C1 Orbs · list, create, open one | — | C12 One Orb · resize, move, back up, delete
C1 Orbs · list, create, open one | — | 4 · Create an Orb
C12 One Orb · resize, move, back up, delete | — | 5 · Manage an Orb
N1–N12 Networking · VPCs, security groups, IPs, DNS | — | 6 · Network and access
O10–O16 Members, quotas, settings · owners add people, change caps | — | 3 · Projects and people
S1 O1–O9 Storage and monitoring · volumes, snapshots, charts, alerts | — | 9 · Charts and alerts
G7–G13 T1–T6 Top bar and side menu · on every screen | — | 8 · Getting around
T7–T15 Any list or action · loading, empty, errors, access | — | 10 · States and errors
G3 Projects · all memberships, no selection | Administration · admins only | A1 Cluster overview · quorum, leader, nodes, capacity
A1 Cluster overview · quorum, leader, nodes, capacity | — | A3–A10 Cluster and nodes · nodes, pools, settings, placement
A1 Cluster overview · quorum, leader, nodes, capacity | — | A11–A18 People and catalog · users, sign-in, sizes, images
A1 Cluster overview · quorum, leader, nodes, capacity | — | A19–A22 Network and operations · ranges, IP pools, backups, audit
A3–A10 Cluster and nodes · nodes, pools, settings, placement | — | 7 · Admin and Strata

## Flow 2

[2 · Sign-in and accounts](02-sign-in-and-accounts.png)

[Try the sign-in methods](../sign-in.html) · [Recovery and policy rules](transitions.md#sign-in-methods)

From | Label | To
---|---|---
Open Nephos | — | G1 Sign in · Forgot password? Ask an admin.
G1 Sign in · Forgot password? Ask an admin. | — | Which way?
Which way? | username | Nephos checks · username and password
Nephos checks · username and password | — | Correct?
Correct? | yes | Signed in · same Nephos user either way
Correct? | no | G2 Local sign-in failed · Try again or ask for a reset.
Which way? | SSO | Provider’s sign-in page · any OIDC provider, e.g. Kanidm
Provider’s sign-in page · any OIDC provider, e.g. Kanidm | Provider responds | Nephos finds your user · roles never come from its groups
Nephos finds your user · roles never come from its groups | — | Signed in · same Nephos user either way
Signed in · same Nephos user either way | — | G3 Projects · always open after sign-in
G3 Projects · always open after sign-in | Select a project | G6 Project dashboard
G3 Projects · always open after sign-in | No memberships | No projects yet · create one, or ask to be added
No projects yet · create one, or ask to be added | — | 3 · Projects and people
A13 Sign-in settings · Protect local admin access and check for lockouts. | Enable | G1 Sign in · Forgot password? Ask an admin.
A11 A12 Users · Manage methods and require SSO per user. | Policy | Correct?
G2 Local sign-in failed · Try again or ask for a reset. | — | G1 Sign in · Forgot password? Ask an admin.
Provider’s sign-in page · any OIDC provider, e.g. Kanidm | Offline | G2 SSO unavailable · Use a password if allowed.
G2 SSO unavailable · Use a password if allowed. | local sign-in | G1 Sign in · Forgot password? Ask an admin.
G14 Profile · Password enabled | — | Link SSO · Verify current password
Link SSO · Verify current password | — | Sign in at provider · Use the identity to link
Sign in at provider · Use the identity to link | — | Check identity · Already linked or expired?
Check identity · Already linked or expired? | Available | G14 Both methods · Same projects and roles
Check identity · Already linked or expired? | Already linked or expired | Link failed · Keep password. Retry or ask an admin.
G14 Profile · SSO connected | — | Set password · Check SSO policy
Set password · Check SSO policy | — | Verify with SSO · Use the linked identity
Verify with SSO · Use the linked identity | — | G18 Set password · Enter and confirm 12+ characters
G18 Set password · Enter and confirm 12+ characters | — | G14 Both methods · SSO stays connected
G18 Set password · Enter and confirm 12+ characters | Confirmation differs | G19 Mismatch · Correct confirmation and retry.
G14 Profile · Both methods enabled | — | Unlink SSO · Explain loss of SSO access
Unlink SSO · Explain loss of SSO access | — | Verify password · Check policy again
Verify password · Check policy again | — | Confirm unlink · End other sessions
Confirm unlink · End other sessions | — | G14 Password only · Sign in locally
Verify password · Check policy again | Policy changed | SSO required · Keep SSO. Contact an admin.

## Flow 3

[3 · Projects and people](03-projects-and-people.png)

From | Label | To
---|---|---
G3 Projects | — | Creating allowed?
Creating allowed? | yes | G4 New project · name and description
G4 New project · name and description | — | Under your limit?
Under your limit? | yes | G3 Projects · new project listed, owner
G3 Projects · new project listed, owner | Select a project | G6 Project dashboard
Creating allowed? | no | Admins only · ask an admin to create it
Under your limit? | no | G5 Over limit · you keep your projects but can’t create one
G6 Project dashboard | — | O10 O12 Members · owner, member or viewer
G6 Project dashboard | — | O13 Quotas · used against caps
G6 Project dashboard | — | O15 Project settings
O10 O12 Members · owner, member or viewer | — | O11 Add member · owners only; pick a role
O11 Add member · owners only; pick a role | — | Gun is a member · can create and delete Orbs, disks, VPCs
O13 Quotas · used against caps | — | O14 Edit caps · owners only; blank means default
O14 Edit caps · owners only; blank means default | — | Caps saved · checked whenever something is created
O15 Project settings | — | Project empty?
Project empty? | yes | O16 Project deleted · type its name; can’t be undone
Project empty? | no | Delete Orbs, volumes and VPCs first · Delete stays off until then (O15)
A14 Projects settings · who can create; default limits | who can create | Admins only · ask an admin to create it
A12 Edit user · project limit for one user | sets the limit | G5 Over limit · you keep your projects but can’t create one

## Flow 4

[Resource names and rename outcomes](#resource-names)

[4 · Create an Orb](04-create-an-orb.png)

From | Label | To
---|---|---
C1 Orbs · Create Orb | — | C5 Name, image and size · Ubuntu 24.04 and n1.medium by default
C5 Name, image and size · Ubuntu 24.04 and n1.medium by default | — | C6 Network and access · IP pool, SSH key, console password
C6 Network and access · IP pool, SSH key, console password | — | C7 C8 Advanced · node, device, recipes; a GPU ticks CUDA
C7 C8 Advanced · node, device, recipes; a GPU ticks CUDA | — | Fits caps and a node?
Fits caps and a node? | yes | New key pair?
Fits caps and a node? | no | C9 Refused, with the reason · over a cap, or no node has room
C9 Refused, with the reason · over a cap, or no node has room | change size or node | C7 C8 Advanced · node, device, recipes; a GPU ticks CUDA
New key pair? | no | C11 Creating · progress and serial log
New key pair? | yes | C10 Private key · shown once, never stored
C10 Private key · shown once, never stored | — | C11 Creating · progress and serial log
C11 Creating · progress and serial log | order | Strata builds it · image clone, cloud-init, vNIC
Strata builds it · image clone, cloud-init, vNIC | status | C11 Creating · progress and serial log
C11 Creating · progress and serial log | — | Booted?
Booted? | yes | C12 dev-2 running · SSH line ready to copy
Booted? | no | C31 Failed · reason shown; console on C19
A15 A16 Sizes and images · n1 series, image catalog | sizes, images | C5 Name, image and size · Ubuntu 24.04 and n1.medium by default
A19 IP pools · which nodes serve each pool | pools | C6 Network and access · IP pool, SSH key, console password
A10 A17 Placement and recipes · overcommit, headroom, recipes | rules, recipes | C7 C8 Advanced · node, device, recipes; a GPU ticks CUDA

## Flow 5

[C29 confirmation and C47 progress](transitions.md#delete-an-orb) · [Restore review and progress](transitions.md#restore-from-a-backup) · [Resource names and rename outcomes](#resource-names)

[5 · Manage an Orb](05-manage-an-orb.png)

From | Label | To
---|---|---
C12 Orb page · tabs: observability, console, disks, snapshots | — | C26 Resize · pick a new size
C12 Orb page · tabs: observability, console, disks, snapshots | — | C27 Move to node · pick atlas
C12 Orb page · tabs: observability, console, disks, snapshots | — | S8 Backups · per Orb, stored off the node
C12 Orb page · tabs: observability, console, disks, snapshots | — | C23 S6 Snapshots · local copy-on-write
C12 Orb page · tabs: observability, console, disks, snapshots | — | C29 Delete dev-1 · Choose disks. Type name to confirm.
C12 Orb page · tabs: observability, console, disks, snapshots | — | C30 Shows Unknown · its node isn’t answering (H-6)
C12 Orb page · tabs: observability, console, disks, snapshots | — | C19 Console · serial console, boot messages
C26 Resize · pick a new size | — | Shrink, or past 2×?
Shrink, or past 2×? | no | Node has free RAM?
Node has free RAM? | yes | Grows live · no restart
Shrink, or past 2×? | yes | Needs a stop or restart · shrink: stop first; past 2×: restart
Node has free RAM? | no | Refused, or a cold move · to a node with free RAM (D-71)
C27 Move to node · pick atlas | — | Has a device?
Has a device? | no | Quorum holds?
Quorum holds? | yes | Cold move · stop, pull the image, copy the thin layer
Cold move · stop, pull the image, copy the thin layer | — | Running on atlas
Has a device? | yes | Can’t move · a device ties it to its node (H-47)
Quorum holds? | no | C28 Refused · no quorum, so risky changes wait
S8 Backups · per Orb, stored off the node | — | Backups on?
Backups on? | yes | Backup runs · verified disk copies on the chosen destination
Backup runs · verified disk copies on the chosen destination | — | S10 Restore · turns a file back into a disk
S10 Restore · turns a file back into a disk | replace existing disks | S21 Confirm replacement · review the target and lost contents
S21 Confirm replacement · review the target and lost contents | cancel | S10 Restore · turns a file back into a disk
S10 Restore · turns a file back into a disk | new Orb accepted | S33 Restore progress
S21 Confirm replacement · review the target and lost contents | replacement accepted | S33 Restore progress
S33 Restore progress | succeeds | Restored Orb and volumes
S33 Restore progress | fails | S34 Restore failed · show failed step and recovery
Backups on? | no | S9 Turn on backups · destination, schedule and retention · all attached disks
S9 Turn on backups · destination, schedule and retention · all attached disks | — | Backup runs · verified disk copies on the chosen destination
C23 S6 Snapshots · local copy-on-write | — | S7 Roll back · disk returns to the snapshot
S7 Roll back · disk returns to the snapshot | — | Rolled back
C29 Delete dev-1 · Choose disks. Type name to confirm. | cancel | Orb details or originating Orbs list
C29 Delete dev-1 · Choose disks. Type name to confirm. | confirmed and accepted | C47 Deleting dev-1 · Track the job. Keep other disks.
C47 Deleting dev-1 · Track the job. Keep other disks. | succeeds | Orbs list · show retained volumes
C47 Deleting dev-1 · Track the job. Keep other disks. | fails | Operation details · reconcile actual resource and disk state
C19 Console · serial console, boot messages | — | Console password set?
Console password set? | yes | Logs in at the prompt · as the Orb’s own user
Console password set? | no | C20 SSH keys only · boot messages, but no login
C30 Shows Unknown · its node isn’t answering (H-6) | — | Node back?
Node back? | yes | Real status again · it kept running if the node did
Node back? | no | No failover · restore a backup, or wait (H-5)

## Flow 6

[Resource names and rename outcomes](#resource-names)

[6 · Network and access](06-network-and-access.png)

From | Label | To
---|---|---
N1 VPCs | — | N2 Create VPC · a free range is suggested
N2 Create VPC · a free range is suggested | — | In a reserved range?
In a reserved range? | no | VPC created
VPC created | — | N14 Add subnet · Enter a CIDR within the VPC.
N14 Add subnet · Enter a CIDR within the VPC. | — | Subnets overlap?
Subnets overlap? | no | Subnet created
Subnets overlap? | yes | N15 Subnet range conflict · Choose another range.
In a reserved range? | yes | N2 Rejected · pick another range
N2 Rejected · pick another range | try again | N2 Create VPC · a free range is suggested
N1 VPCs | — | N5 Share VPC · one owner project, others join
N5 Share VPC · one owner project, others join | — | Shared · other projects can place Orbs in it
N6 N7 Security group · inbound blocked by default | — | N8 Add rule or preset · web: 80, 443; ssh: 22
N8 Add rule or preset · web: 80, 443; ssh: 22 | — | Rules copied in · preset edits don’t change them
N9 Pseudo public IPs · from the admin’s LAN pools | — | N27 Move to another Orb · Select the destination Orb.
N27 Move to another Orb · Select the destination Orb. | — | Strata sends GARP · LAN learns the new holder (H-20)
N10 Virtual IPs | — | N30 Choose allowed Orbs · Select which Orbs can hold the IP.
N30 Choose allowed Orbs · Select which Orbs can hold the IP. | — | One holder at a time · about 1 s to switch; works while Nephos is down
N11 DNS records · automatic names and PTR | — | N12 Add record
N12 Add record | — | Supported type?
Supported type? | yes | Record added
Supported type? | no | Not supported · only A, AAAA, CNAME, TXT, SRV (H-43)
A19 Network settings · reserved ranges, IP pools | — | Older VPCs in conflict · they overlap a new reserved range, and keep running
A19 Network settings · reserved ranges, IP pools | — | A20 Add IP pool · Enter the LAN address range.
A20 Add IP pool · Enter the LAN address range. | — | A73 Choose serving interfaces · One per node. VLANs come from Strata.
A73 Choose serving interfaces · One per node. VLANs come from Strata. | save | Bindings still available?
Bindings still available? | yes | Pool ready · Verified bindings saved.
Bindings still available? | no | A74 Interface unavailable · Refresh inventory and select again.
A74 Interface unavailable · Refresh inventory and select again. | refresh | A73 Choose serving interfaces · One per node. VLANs come from Strata.

## Flow 7

[Backup forms, test and return](transitions.md#backup-administration)

[7 · Admin and Strata](07-admin-and-strata.png)

Open a node from A1 or A3. Switching tabs keeps the node selected. Workloads and storage span projects and are read-only. A5 and A6 share one Overview tab. On loss of contact, preserve the selected node, range, refresh controls, allocations and all six charts. Stop lines at the last sample. Show unavailable live values and a banner with the last contact, quorum and conditional stand-in time when known. On recovery remove the banner and resume plotting without bridging the gap. Show unknown workload states in Workloads.

A9 and A48 retain the read-only service addresses. The segmented example has separate Strata and Nephos VIPs. A4 always uses the management address. A6 names a stand-in only when eligibility and timing are known. Without a candidate, show the unchanged voter set and reduced redundancy.

A80 defaults to a token-only command. A81 and A82 are optional for unattended joins. The token carries the cluster virtual IP and CA fingerprint. The joining host verifies the cluster and asks the operator to confirm eligible local storage before initialization.

[Overview](../screens/admin/README.md#a5) · [Workloads](../screens/admin/README.md#a75) · [Storage](../screens/admin/README.md#a76) · [Activity](../screens/admin/README.md#a77)

From | Label | To
---|---|---
A3 Nodes | Add node | A80 Select node disks
A80 Select node disks | Add disk or partition | A81 Choose by model and size
A81 Choose by model and size | Check a device | A82 Selected devices
A82 Selected devices | Uncheck the last device | A81 Choose by model and size
A82 Selected devices | Done | A80 Select node disks
A81 Choose by model and size | Done | A80 Select node disks
A80 Select node disks | Generate with optional devices | A4 Join command ready
A4 Join command ready | — | Run the join command · one-time token
Run the join command · one-time token | Confirm local storage or verify bound devices | Node joins · certificate and storage pools ready
Node joins · certificate and storage pools ready | — | boreas is up · as a compute node
boreas is up · as a compute node | — | A5 Node Overview
A5 Node Overview | stops answering | A6 Same Overview with outage banner and history
A6 Same Overview with outage banner and history | Contact restored | A5 Node Overview
A9 Cluster settings · service addresses, control nodes, rank, lease, MTU | — | L + drift below E?
L + drift below E? | yes | Saved · sent to every node
L + drift below E? | no | Can’t save · two leaders could exist (D-104)
A7 Remove node · type its name to confirm | — | Node removed · certificate revoked (H-27)
A21 Backups · test target, set cap and schedule | — | A78 Add destination · test connection and save
Control node down | — | Wait 5 minutes · configurable (D-59)
Wait 5 minutes · configurable (D-59) | — | Back in time?
Back in time? | no | Check all VIP paths
Check all VIP paths | Eligible and quorum holds | Catch up learner, then promote
Check all VIP paths | No eligible replacement | Keep voter set and report reduced redundancy
Catch up learner, then promote | Preferred node returns | Recheck all VIP paths and catch up before restoring the vote (D-60)
Back in time? | yes | Nothing changes
Wait 5 minutes · configurable (D-59) | meanwhile | Quorum lost?
Quorum lost? | yes | Read-only · Orbs keep running; risky changes refused (D-97)
Leader’s node down | — | New leader elected · Configured VIPs follow the same leader (D-55)
New leader elected · Configured VIPs follow the same leader (D-55) | — | Higher rank returns · Transfer only after eligibility and catch-up checks (D-58)
Thin pool fills | — | A8 80%: warning · alert in the bell; shown on Storage pools
A8 80%: warning · alert in the bell; shown on Storage pools | — | 90%: blocked · no new Orbs or snapshots there (H-36)
A78 Add destination · test connection and save | — | A21 Backups · select an external destination
A21 Backups · select an external destination | — | A79 Edit backup schedule · choose a preset or customize
A79 Edit backup schedule · choose a preset or customize | — | Ready for backups · members back up Orbs, admins encrypt system archives

## Flow 8

[Notifications and Operations](transitions.md#projects-notifications-and-operations)

[8 · Getting around](08-getting-around.png)

From | Label | To
---|---|---
Any screen | — | Top bar · services, project, search, account
Top bar · services, project, search, account | — | G7 Services menu · all 12 services, by category
Top bar · services, project, search, account | — | G9 Project switcher · search your projects
Top bar · services, project, search, account | — | G10 Search · press /; Orbs, VPCs, volumes
Top bar · services, project, search, account | — | G11 Notifications · alerts and finished jobs
Top bar · services, project, search, account | — | G12 Help menu · docs, shortcuts, about
Top bar · services, project, search, account | — | G13 Account menu · profile, SSH keys, sign out
G7 Services menu · all 12 services, by category | — | G8 Type to filter · e.g. “snap” finds Volumes and snapshots
G8 Type to filter · e.g. “snap” finds Volumes and snapshots | pick one | T1 Service opens · its side menu is a narrow rail
T1 Service opens · its side menu is a narrow rail | — | T2 Hover the rail · menu opens over the page
T2 Hover the rail · menu opens over the page | — | Pin it?
Pin it? | yes | T3 T4 Menu pinned · page moves right; stays open
Pin it? | no | Menu closes · when the pointer leaves
T1 Service opens · its side menu is a narrow rail | switch service | T5 Another service · menu shows only that service
G9 Project switcher · search your projects | — | G6 T6 Project dashboard · menu shows project pages
G10 Search · press /; Orbs, VPCs, volumes | — | Result opens · in this project
G11 Notifications · alerts and finished jobs | — | O8 Incident · what fired, and when
O8 Incident · what fired, and when | — | 9 · Charts and alerts
G12 Help menu · docs, shortcuts, about | — | T16 Keyboard shortcuts · also opens with ?
G13 Account menu · profile, SSH keys, sign out | — | G14 Profile · details and sign-in methods
G14 Profile · details and sign-in methods | — | G15 SSH keys · used when you create Orbs
G15 SSH keys · used when you create Orbs | — | G16 Add SSH key · paste a public key
G13 Account menu · profile, SSH keys, sign out | sign out | G1 Signed out · back to Sign in
Top bar · services, project, search, account | — | T17 Cluster status · pill in the top bar: quorum, leader
T17 Cluster status · pill in the top bar: quorum, leader | admins only | A1 Cluster overview · nodes, capacity, warnings

## Flow 9

[Metrics Explorer and panel states](transitions.md#metrics-and-failure-scope)

[9 · Charts and alerts](09-charts-and-alerts.png)

From | Label | To
---|---|---
C12 Orb details | — | C15 Observability tab · CPU, memory, disk, network; refreshes every minute
C15 Observability tab · CPU, memory, disk, network; refreshes every minute | — | C16 Pick metrics · choose which charts show
C16 Pick metrics · choose which charts show | — | C17 Time range · 1 hour to 30 days, or custom
C17 Time range · 1 hour to 30 days, or custom | — | C15 Hover a chart · reads every series; drag to zoom
C15 Hover a chart · reads every series; drag to zoom | — | C18 Chart menu · export CSV, or open in explorer
C18 Chart menu · export CSV, or open in explorer | open in explorer | O1 Metrics explorer · any resource in the project
Monitoring | — | O1 Metrics explorer · any resource in the project
O1 Metrics explorer · any resource in the project | — | O2 Pick a metric · resource, category, metric
O2 Pick a metric · resource, category, metric | — | O3 Group by · by Orb, node or disk
O3 Group by · by Orb, node or disk | — | Data in range?
Data in range? | yes | O1 Chart and series table · sort, hide or isolate a series
Data in range? | no | O4 No data · widen the range, or pick another
O4 No data · widen the range, or pick another | try again | O2 Pick a metric · resource, category, metric
O1 Chart and series table · sort, hide or isolate a series | — | O7 Create alert policy · above X for N minutes
O7 Create alert policy · above X for N minutes | — | Nephos checks it · every minute
Nephos checks it · every minute | over the line | Incident opens · above the line for N minutes
Incident opens · above the line for N minutes | — | G11 Bell · the only channel in 1.0
G11 Bell · the only channel in 1.0 | — | O8 Incident · chart at the time it fired
O8 Incident · chart at the time it fired | — | Closes itself · when the metric is back to normal
Alerts | — | O5 Incidents · open and closed
O5 Incidents · open and closed | — | O6 Policies · edit or turn off
O9 Activity · project events | — | Pick a time range · the same picker as charts
Pick a time range · the same picker as charts | — | Events in that range

## Flow 10

[Panel, page and action failures](transitions.md#metrics-and-failure-scope)

[10 · States and errors](10-states-and-errors.png)

From | Label | To
---|---|---
Open a list | — | T7 Loading · rows show as placeholders
T7 Loading · rows show as placeholders | — | Loaded?
Loaded? | yes | Any items?
Any items? | yes | C1 List · e.g. Orbs
C1 List · e.g. Orbs | — | C4 Filter · by status, node or name
Loaded? | no | T10 Couldn’t load · reason and Retry
Any items? | no | T8 Empty · explains the service; Create Orb
T8 Empty · explains the service; Create Orb | — | 4 · Create an Orb
T10 Couldn’t load · reason and Retry | retry | T7 Loading · rows show as placeholders
C4 Filter · by status, node or name | no match | T9 No results · nothing matches the filter
T9 No results · nothing matches the filter | clear filters | C1 List · e.g. Orbs
Click an action | — | Allowed?
Allowed? | yes | Nephos runs it
Nephos runs it | — | Worked?
Worked? | yes | T14 Toast · says what finished
Allowed? | no | T11 No permission · button off; hover says who can
Worked? | no | T14 Error toast · reason; stays until closed
Open a link | — | Exists, and yours?
Exists, and yours? | yes | Page opens
Exists, and yours? | no | T12 Not found · link back to the project
Session ends | — | T13 Signed out · your place is kept
T13 Signed out · your place is kept | — | G1 Sign in
G1 Sign in | — | Back on the same page
Leave a form | — | Unsaved changes?
Unsaved changes? | yes | T15 Unsaved changes · stay, or discard and leave
Unsaved changes? | no | Page closes

## Flow 11

[Image operations and terminal results](transitions.md#accepted-writes)

[11 · Image catalog](11-image-catalog.png)

From | Label | To
---|---|---
A16 · Images · Refresh now or daily | — | Fetch release metadata · No image files downloaded
Fetch release metadata · No image files downloaded | — | Valid catalog?
Valid catalog? | Yes | A23 · First use · All versions start disabled
A23 · First use · All versions start disabled | — | A24 · Details · Source, architecture and size
A24 · Details · Source, architecture and size | — | Choose a version · Other versions stay unchanged
Valid catalog? | No | A34 · Catalog offline · Keep the last verified list. Retry.
A25 · Enable · Confirm one version | — | A26 / A38 · Storage · Automatic, chosen node or NAS
A26 / A38 · Storage · Automatic, chosen node or NAS | — | A27 · Download · Reserve space and stage file
A27 · Download · Reserve space and stage file | — | Size and SHA-256 · match?
Size and SHA-256 · match? | Yes | Ready for new Orbs · Publish verified original
Ready for new Orbs · Publish verified original | — | First Orb on a node · Cache on demand. Clone locally.
Size and SHA-256 · match? | No | A28 · Verification failed · Discard staged file and retry
A16 · Add custom image · Choose the source | — | A29 / A30 · Import · Upload file or use direct URL
A29 / A30 · Import · Upload file or use direct URL | — | Fields valid?
Fields valid? | Yes | Import to library · Track the operation
Import to library · Track the operation | — | A37 · Review · Custom image starts disabled
A37 · Review · Custom image starts disabled | — | Enable for new Orbs · After admin approval
Fields valid? | No | A36 · Fix fields · Correct URL or duplicate name
A35 · Actions · Select one installed version | — | A31 · Disable · Existing Orbs keep running
A31 · Disable · Existing Orbs keep running | — | A35 · Delete image · Check current disk references
A35 · Delete image · Check current disk references | — | No linked disks?
No linked disks? | Yes | A33 · Confirm deletion · Type the image name
A33 · Confirm deletion · Type the image name | — | Original removed · Catalog version stays listed
No linked disks? | No | A32 · Still in use · Keep the file and review linked Orbs

## Resource names

[Screen map and acceptance checks](../naming/README.md) · [Try the flow](../naming/index.html)

```mermaid
flowchart TD
  A[Create form] --> B{Edit suggestion?}
  B -->|Keep or clear| C[Omit name]
  B -->|Replace| D[Validate explicit name]
  C --> E[Allocate first free UTC name]
  E --> F[Show returned name and ID]
  D -->|Available| F
  D -->|Invalid or taken| A
  F -->|Member chooses Rename| G[Select current name]
  G -->|Save changed name| H[PATCH with If-Match]
  H -->|Conflict| G
  H -->|Stale| I[Show latest name with draft]
  I -->|Review and save| H
  H -->|Success| J[Update references and announce]
  G -->|Cancel or Escape| K[Return focus without changes]
```

The same rename flow starts from existing resource details or row actions. A viewer can inspect the name and stable identity. Keep workload hostnames and automatic DNS entries unchanged.
