# Console transition contracts

[Diagram transcripts](README.md) · [Browser routes and API handoff](../handoff.md#browser-routes) · [Screen evidence](../ux/inventory.md)

Use these transitions with the owning diagram and the [dashboard interaction rules](../dashboard.md). Screen IDs identify design states. Parameters below identify the data a view needs. Use the existing static routes and their query parameters for persistent tabs. Keep overlays in the current page and restore focus to their trigger on close. Revalidate authorization and IDs on entry, reload, Back and scope change. Leave drafts and secrets out of URLs.

## Shared tab views

Resource tabs keep the same authorized resource header and selection. Back restores the previous tab or list state. Activity uses the [O9 event table](../screens/operations/README.md#o9) with the specified scope and time range. Observability uses the [C15 charts](../screens/compute/README.md#c15) and [F5 time controls](../screens/foundations/README.md#f5), with metric descriptors and queries restricted to the selected resource. Refresh and retry the affected panel independently.

| Screen | Destination | Entry and parameters | Return and unavailable states |
| --- | --- | --- | --- |
| [G11](../screens/account/README.md#g11) | All → G11 notification list | From the bell, switch Unread to All. Call `listNotifications` with its authorized account scope and omit the unread filter. Start the new filtered view at its first page. Opening All sends no read mark. | Toggle back to Unread without closing the bell. Close returns focus to the bell. Use an empty list or an inline retry as appropriate. Alert rows open O8 and operation rows open the authorized job. View all alerts opens O5. |
| [O1](../screens/operations/README.md#o1) | Query → O1 explorer editor | Enter from Builder with the same project, time range and applied query. Provide an editor for the supported `MetricQuery` fields and validate against descriptors and the API schema. Run applies the validated draft through `queryMetrics`. | Keep the last applied chart during edits or a failed read. Preserve valid input, show validation near the editor and map a successful query back into Builder. Returning with a dirty draft uses T15. |
| [C11](../screens/compute/README.md#c11) | Backups → S8 list pattern inside Orb details | Open Backups with the current project and Orb ID. Read `getBackupPolicy` and `listBackups` scoped by workload. Use S9 for policy changes once lifecycle and permissions allow them. | Back or Details returns to C11 while creating and C12 or C31 after resolution. If backup data is unavailable yet, explain the dependency and keep tracking creation. An eligible Orb with backups off uses the S8 off state. |
| [S3](../screens/storage/README.md#s3) | Observability → C15 charts | Open under the current volume header. Query supported volume descriptors and pass the volume ID in `filter.resource_ids`. Keep the selected time range on return. | Missing points use O4, node unreachability shows availability, and query failure shows a panel retry. Details returns to S3. |
| [S3](../screens/storage/README.md#s3) | Activity → O9 event table | Open the volume activity panel with project, time range, `resource_type=volume` and the volume ID in `resource_id`. | Use O26 for authorized event details. Closing restores the event row. Return to S3 with the same volume. |
| [N3](../screens/network/README.md#n3) | Activity → O9 event table | Open the VPC activity panel with project, time range, `resource_type=vpc` and the selected VPC ID. Keep sharing permissions in force and show only events the API returns for the current scope. | Use O26 for event details. Return to Subnets with the same VPC. Show scoped empty activity or the applicable access state. |
| [N7](../screens/network/README.md#n7) | Outbound rules → N7 rule table and N8 form | Load the selected group with `getSecurityGroup`. Filter rules by direction, label the peer Destination and state the outbound policy when no rules are present. Add with `addSecurityRule` and remove with `removeSecurityRule` using the current group ETag. Offer a preset only for its supported direction. | Cancel returns to the Outbound rules tab and originating control. Preserve the form on a validation failure. On a stale group, reload and reconcile the draft before saving. |
| [N7](../screens/network/README.md#n7) | Orbs → C1 table pattern inside security group | Use `getSecurityGroup` and show the authorized Orb references from `used_by` for the selected group and project. Load supplementary row fields only when authorized. | A permitted Orb row opens C12. Back returns to the same group and tab. Show an empty attachment list for a confirmed empty result and safe unavailable feedback for missing data. |
| M2.10 | Observability → C15 charts, M2.15 explorer | Use the Spark ID and project with Spark metric descriptors and their units. Open in explorer preserves resource, metric and time range. | Use O4 for no points. Return to the Spark tab with the same ID and range. |
| M2.10 | Console → C19 terminal pattern | Use `openSparkConsole` with project and Spark ID. Respect server write capability and availability. M2.37 command output uses `streamSparkOutput` as a separate read-only view. | Close the stream on exit or scope loss. Return to M2.10. Show a reason and Retry for a recoverable disconnect. |
| M2.10 | Activity → O9 event table | Scope `listAuditEvents` to project, time range, `resource_type=spark` and Spark ID. | Use O26 and restore the originating event row on close. Return to Spark Details. |
| M2.13 | Details → M2.13 resource header with C12 details layout | Load `getCube` with project and Cube ID. Show OCI image, size, node, network, published ports and mounts as returned. Gate resource actions with current role and state. | Logs opens the M2.13 log panel on the same Cube. Preserve safe log range and search state on return. Show T11 or T12 for lost access. |
| M2.13 | Observability → C15 charts, M2.15 explorer | Use the Cube ID and project with Cube metric descriptors and their units. Open in explorer preserves resource, metric and time range. | Use O4 for no points. Return to the Cube tab with the same ID and range. |
| M2.13 | Activity → O9 event table | Scope `listAuditEvents` to project, time range, `resource_type=cube` and Cube ID. | Use O26 and restore the originating event row on close. Return to Cube Details or Logs. |
| M3.7 | Details → M3.7 account header with C12 details layout | Load `getIamAccount` with project and account ID. Show the account, role, description, state and token count. M3.17 and M3.18 are the edit and disable overlays. | Close an overlay back to Details and restore focus. Tokens returns to M3.7 with the same account. |
| M3.7 | Activity → O9 event table | Load project audit events for the selected IAM account ID and time range. Use the IAM account resource type emitted by audit events. An actor filter can show actions performed by that account within the project. | Show authorized events only and redact token material. O26 returns to the same event row. Details and Tokens keep the selected account. |
| M3.10 | macOS → M3.10 installation panel | Select macOS on `/cli/`. Show the verified release artifact for Apple silicon or Intel as available. For an archive, explain extraction and how to put the `nephos` binary on the shell PATH. For a package, follow its release installation steps. Verify using `nephos version`. | Preserve the macOS selection on reload and Back. If a signed or verified release is unavailable for the selected architecture, show installation unavailable and hide the copy control. Keep the shared sign-in steps below the panel. |
| M3.10 | Windows → M3.10 installation panel | Select Windows on `/cli/`. Offer the verified release artifact for the selected Windows architecture when available. For an archive, extract `nephos.exe`, add its folder to the user PATH, open a new terminal and run `nephos version`. For an installer, follow its release installation steps. | Preserve the Windows selection on reload and Back. Show installation unavailable without an artifact and hide the copy control. Keep the shared sign-in steps below the panel. |

## MVP 1 transitions

### Projects, notifications and operations

- After every successful local or SSO sign-in, open G3 Projects at `/projects/` with no selection. This applies to administrators and users with zero, one or multiple memberships. Never reopen a previous project on sign-in. An empty list stays on G3. Administrators can open Administration directly. After project creation, refresh G3. Enter G6 only when the user explicitly chooses a project and its membership is revalidated. Use G17 when the project is read-only. Create from G4, return to G3 on cancel, show G5 on limit and G22 on a name conflict. Keep the name editable in G4 with the description intact. Clear the conflict when the name changes and submit only on an explicit Create project action. G9 switches project scope and clears obsolete requests and selections.
- G11 Unread and All share the notification panel. Keep its paging and read cursor behavior under [Events G11](../handoff.md#acceptance-tests). From the project Operations navigation or an accepted project write, open [G23](../screens/account/README.md#g23) with the authorized project and optional state or target filter. Select an operation by ID. G28 is the empty filtered list and Clear filter returns to G23.
- G23 → G24 when a member requests cancellation of a queued operation. Keep job dismisses the dialog and returns focus without a write. Cancel job calls `cancelOperation` once. A confirmed cancellation refreshes G23 and shows the job as Cancelled. A 409 race opens G25 with a refreshed status and returns to tracking. G26 presents a successful terminal result. Failed jobs use the same detail layout with the failed step, safe recovery and request ID when available.

### Accepted writes

For a 202, read the response schema in [OpenAPI](../../../api/nephos-api.yaml). An `Accepted` response contains an `Operation` directly. A `CreateResult` carries it in `operation`. Track the returned `Operation.id` across navigation. A synchronous write refreshes its owning view after success. A validation-only response leaves the draft open.

| Shared operation panel | Data and action |
| --- | --- |
| Progress | Show **Operation ID** and **View operation**. Use the full ID for navigation even if the label is shortened. Read `target`, `state` and `steps` from the authorized operation. Order steps by `seq`. Count only `done` steps as complete. Keep unknown progress indeterminate. |
| Details | View operation opens the job identified by `getOperation` with its target, `created_by`, `created_at` and available timing. Require current viewer access for a project job or admin access for a cluster job. Close returns focus without cancelling. A scope change clears the old result and stops that subscription. |
| Failure | C40, S31, S34 and M2.40 share this treatment. Keep the failed step visible, explain a safe next action and show **Request ID** from `Operation.error.request_id` when present. Omit unavailable fields. Keep the operation ID available to reopen the job. |
| Reconnect and completion | Resume by ID with `getOperation`, authorized events or `waitOperation`. A dropped stream or wait timeout leaves the outcome unknown. Reconcile the job and current resource before retrying. Deduplicate terminal feedback by ID and use T14 once with a link to the result or recovery. |

| Origin | Acceptance and result |
| --- | --- |
| Flow 4 Orb create | `createOrb` → C10 for a generated key and C11 for accepted progress. Finish at C12 or C31 using the assigned Orb ID. C9 is a pre-acceptance refusal and returns to the create draft. |
| Flow 5 Orb lifecycle | C25, C26, C27 and C34 enter the matching stop (C44), resize (C41), move (C39) or restart (C46) progress. C42 returns to the stop or restart choice. C40 tracks interrupted movement before any retry. Show unknown power state when unconfirmed and reconcile both nodes before retrying. Start uses C45. C38 retries a failed placement via C48. |
| Flow 5 volumes and snapshots | S2/S12 → S22/S23, S4/S13 → S24/S25, S5 → S26, C23 → C43 and S14/S15/S7 → S27/S28/S29. A successful operation refreshes the active volume, snapshot or Orb scope. Return to the list when the target was deleted. |
| Flow 5 backups and restore | S19 → S30, then refreshed S8 on success or S31 on failure. S20 → S32, then refreshed restore points. S10 enters restore review as described below. |
| Flow 6 networking | Use the accepted job panel for endpoints that return 202. On synchronous success, refresh the current VPC, group or network collection and retain its scope. N15, N16, N18, N20, N25 and N35 keep the prior context and expose the relevant constraint. |
| Flow 7 cluster | A7 → A43 on acceptance and A44 if blocked. A70 tracks a database copy. A71 groups the full destination with its measured usage. Manage destinations opens the A21 list without retrying the backup. Cluster operation IDs require admin scope. |
| Flow 11 image catalog | `refreshImageCatalog` returns 204 and reloads A16 using the verified catalog. On failure A34 retains the last verified list. `enableImageRelease` → A27 on acceptance, A28 on verification failure and the updated A16 version on success. A29/A30 use the accepted job for `createImage` and any required `uploadImageFile`. A37 opens after a successful import with the new image disabled. Verify actual completion before publishing an image. |

### Orb bulk actions

Enter [C3](../screens/compute/README.md#c3) from C1 with selected Orb UUIDs in one project. The toolbar emits the selected action and IDs. Its feature owner checks each target’s current state and membership before dispatch. All six writes require at least member access. Keep the selection visible and explain unavailable actions. Opening the toolbar or a review sends no write.

Allow mixed states in the selection. For the chosen action show which Orbs are eligible and which would be skipped, with reasons. A user can continue with the reviewed eligible set. If none qualify, explain why and keep the action disabled. Refresh unknown or stale states before treating a target as eligible. Recheck if the selection changes.

| C3 action | Review and submit | Result per Orb |
| --- | --- | --- |
| Start | `startOrb` with the current Orb ETag and an idempotency key | 202 → C45 |
| Stop | C25 reviews shutdown options before `stopOrb` with the Orb ETag and an idempotency key | 202 → C44 |
| Restart | C34 reviews disruption before `restartOrb` with the Orb ETag and an idempotency key | 202 → C46 |
| Take snapshot | C23 reviews the disks before `takeOrbSnapshot` with an idempotency key | 202 → C43 |
| Turn on backups | S9 reviews a destination from `listWorkloadDestinations` and the schedule. Use the policy ETag from `getBackupPolicy` even when it returns `enabled: false` for `setBackupPolicy` with an idempotency key. | 200 → refresh the returned policy. Track a requested first run separately. |
| Delete | Review [C29](#delete-an-orb) separately for each Orb and confirm its name and disk choices before `deleteOrb`. | 202 → C47 for each accepted deletion |

Keep a result per Orb. Use a distinct idempotency key per target and intended action where supported. Show accepted jobs alongside any refusal or skipped target. After a 412, refresh and review the changed target. On retry, exclude successful and pending work, and reconcile unknown outcomes first. Return to C1 with its safe filters and page. Clear selection on project change.

### Delete an Orb

[C1](../screens/compute/README.md#c1) row action or [C12](../screens/compute/README.md#c12) More → [C29](../screens/compute/README.md#c29) → [C47](../screens/compute/README.md#c47) → reconcile Orbs, Volumes and network allocations.

1. Load the selected Orb, current ETag and attached root and data volumes with their current deletion policies. Start the name field blank and the optional disk deletion controls unchecked. List each affected volume by kind, name and size. Show the pending Keep or Delete result before submission.
2. Use the `DeleteOrbRequest` schema in [OpenAPI](../../../api/nephos-api.yaml). Put each retained volume ID in `keep_volume_ids`, including an unchecked volume whose stored `delete_with_workload` is true. A checked volume is eligible for deletion only when its stored policy is true. A stored false policy keeps the volume even if its ID is omitted. Show that retained outcome and give the reason if removal is unavailable here. For an unknown policy, refresh before allowing a deletion decision and keep the volume if it cannot be verified.
3. Enable Delete only after the current name matches exactly, permissions are current and the impact has been resolved. Cancel or Escape returns focus without a write. Require a strong If-Match covering the Orb, attachment IDs and each deletion policy. Submit an explicit `keep_volume_ids` array, including an empty array only when the reviewed result retains no disks. Reject missing input before dispatch. Validate the same attachment set and policies in the serialized deletion transaction. A stale response refreshes the target and requires a fresh impact review and name confirmation.
4. On 202, enter C47 with the returned operation ID. A disconnected node can delay execution. Keep the pending operation visible and report the last observed step. On success reconcile the Orb list and show retained detached volumes. On failure keep the failed step, request ID and actual resource state, then offer recovery based on those observations.

### Restore from a backup

[S10](../screens/storage/README.md#s10) defaults to a new Orb. Review the backup, destination and restored disks before submitting. Selecting Replace opens [S21](../screens/storage/README.md#s21), which names the current Orb and each disk it will overwrite. Explain the stop and loss of the current disk contents. Recheck the target, permission and current restore eligibility. Cancel returns to S10 with the selected restore point and sends no write. An unknown or unreachable replacement target blocks Replace. The original Orb can be gone.

Use `getBackup` for this project and point. Block both modes if `manifest_verified` is false. Show original disk role, size and identity using `files[].kind`, `source_size_bytes` and `source_volume_id`. A null live reference means the original was removed. For Replace, load the selected target with `getOrb`. Review every source → target pair and require distinct attached targets with matching roles and sufficient capacity. Send `target_orb_id`, `target_orb_etag` and `disk_mappings`. On a changed target, preserve the draft and require fresh confirmation. New Orb uses fresh IDs and omits replacement fields.

After member confirmation, send `restoreBackup` for that backup ID with the selected `RestoreRequest.mode` and an idempotency key. A 202 opens S33 with the returned operation ID. Both modes use S33 and S34. Carry the accepted mode with the job and show only verified consequences when resuming.

S10 illustrates the safe new-Orb default. The replacement example in S21 uses a different eligible target, `web-1`, and one affected volume, `web-1-root` (20 GiB). S33 and S34 continue that replacement example. Keep the actual target, restore point and mode consistent from review through completion.

| Mode | S33 progress | S34 failure and return |
| --- | --- | --- |
| `new_orb` | Identify the new destination and distinguish it from the source. Show allocation and startup only as reported. | Preserve the restore point and check whether the new Orb or disks already exist before another attempt. |
| `replace` | Name the existing Orb and affected disks. Follow the reported stop, overwrite and restart steps. | Show the failed step and request ID when available. Reconcile the current power and disk states before recovery. Never assume the source is unchanged or rollback succeeded. |

On success open the returned or verified target and refresh its disks. After failure retain the restore point and require a deliberate retry with a fresh impact review for Replace.

### Backup administration

[A21](../screens/admin/README.md#a21) Add destination opens [A78](../screens/admin/README.md#a78). Use `testBackupDestination` and track its 202 with the returned job ID. Enable save through `createBackupDestination` after the job confirms the candidate and mount identity. If connection fields change, test the edited candidate again. Keep the draft and display a failed test or save in the form. Successful save refreshes and selects the returned destination.

A21 Edit schedule opens [A79](../screens/admin/README.md#a79) with the current policy, destination, UTC schedule and enabled state. Save through `setSystemBackupPolicy`, refresh the next run and return to A21. Cancel in A78 or A79 restores the initiating control. Run now follows the accepted job and refreshes Recent runs on completion.

### Metrics and failure scope

O1 Builder and Query follow the [shared tab views](#shared-tab-views). O2/O3 select metric and grouping. O4 displays an authorized empty result. An individual chart or read failure uses its own inline status and Retry, preserving other charts and controls. If the owning page cannot load, show the [T10 page state](../screens/shared/README.md#t10) with a safe retry, or T11–T13 for known access and session outcomes. An action failure keeps its originating form or panel state and uses T14 for action feedback when needed. Announce the error once and retain the request ID and recovery where they are visible.

## MVP 2 transitions

Flow numbering follows the MVP 2 diagrams. Use the [operation tracking rules](#accepted-writes) for accepted asynchronous changes.

| Flow | Entry, outcomes and return |
| --- | --- |
| 1 · Tailscale | M2.3 connects the selected VPC and enters M2.21 on 202. M2.2 lists observed replicas and routes. M2.18 changes an advertised subnet and M2.19 shows approval pending until provider status confirms it. Disconnect from M2.2 opens M2.20. Show the VPC, replicas, advertised ranges and resulting loss of tailnet access. Cancel returns to M2.2. `disconnectVpcTailscale` → M2.22 on 202 → refresh connection and route status. Keep actual observed state and recovery on failure. |
| 2 · Cloudflare Tunnel | Connect or edit from M2.4 through M2.23 and track accepted configuration in M2.27. Publish from M2.5 and edit from M2.24. Reconcile the hostname before showing it as live. M2.25 confirms unpublishing one hostname and names its target. Confirm that removal affects this route while the Orb continues running. M2.26 reviews the tunnel and all affected hostnames before disconnect. Cancel returns to M2.4. Track `disconnectCloudflareTunnel` in M2.28 on 202, then refresh observed tunnel and route status. |
| 3 · Sparks | M2.9 → M2.31 if the image is refused as ineligible. Preserve the draft and allow selection of a Spark-ready image. A 202 from `createSpark` enters M2.30, with the Starting row in M2.8. Success opens M2.10 by returned ID. A failed launch shows the actual failed step and reason in M2.30. Reconcile the job before starting a new attempt. Keep the failed Spark's authorized detail, console and output reachable when available. M2.29 opens actions. Start tracks in M2.32, M2.33 confirms Stop and hands off to M2.34, and M2.35 confirms Delete before M2.36. |
| 4 · Cubes | A 202 from `createCube` in M2.12 enters M2.39 with the Pulling row in M2.11. Success opens M2.13. A failed image pull enters M2.40. Display the failed step and safe registry error. Retain non-secret draft values for correction after reconciling the job and any created resource. M2.38 opens actions. Restart M2.42 → M2.43, Start → M2.44, Stop → M2.45 and Delete M2.46 → M2.47. Return to the selected Cube or its filtered list after deletion. |
| 5 · VPC peering | N3 → M2.48 Peering for the selected VPC. Use `listPeeringCandidates` and show both project scopes and CIDRs. Include the owning project, VPC name and range in every radio label and accessible name. Disambiguate identical labels with IDs. Summarize both directions beside Peer and submit the chosen UUID. Require membership in both owner projects and recheck the ranges on submit. Show M2.50 when the ranges overlap or the API reports an overlap after selection. Return to the chooser with the local VPC selected. Remove opens M2.49 with both VPCs, CIDRs and loss of reachability via the peering. Cancel returns to M2.48. A successful `deletePeering` refreshes the authorized peering list. |

### MVP 2 data and permissions

Read current impact data before enabling a destructive action. Follow pagination until the affected set is known. A failed read leaves confirmation disabled with a retry. When scope, permissions or impact change, discard the obsolete review. A 412 requires a fresh read and confirmation.

| Screens | Data source | Action boundary |
| --- | --- | --- |
| M2.1, M2.6, M2.7 | Open menus locally from the authorized shell. Project viewers read `getProjectSummary` for dashboard counts. | Keep project and cluster permissions separate. A missing panel gets its own unavailable state and retry. |
| M2.2, M2.3, M2.18–M2.22 | Project viewers read `getVpcTailscale` for tailnet, replicas and ETag. Join `listVpcTailscaleRoutes` on the selected VPC. List advertised CIDRs, including any awaiting approval, in M2.20. | A member may connect or change advertisement. M2.20 confirms `disconnectVpcTailscale` with the current ETag. Keep the write-only auth key out of previews, history and feedback. |
| M2.4, M2.5, M2.23–M2.28 | Admins read `getCloudflareTunnel` for tunnel name, replicas and ETag. M2.26 lists all affected hostnames from unfiltered `listPublishedHostnames` with their project and workload. | M2.25 invokes `unpublishHostname` for one route using its ETag. M2.26 invokes `disconnectCloudflareTunnel` with the tunnel ETag. Keep the write-only tunnel token out of all reads and drafts. |
| M2.8–M2.13, M2.29–M2.47 | Viewers use `listSparks` / `getSpark` and `listCubes` / `getCube` by project and resource ID. Show server state and message. Use the selected Cube’s `mounts[].volume_id` and path to review attachments before M2.46. | M2.29 and M2.38 are local menus. Member actions use the selected resource. For `createSpark` and `createCube`, 200 `PlacementCheck` reports validation, while 202 `CreateResult` starts tracking. A delete targets the workload only. Never infer a volume deletion from a detach step. |
| M2.14, M2.15 | Use `getQuotas` for the project’s usage and caps. Read metric names and units from `listMetricDescriptors` and query authorized project data with `queryMetrics`. | Opening the picker performs no save. A member creating a dashboard explicitly submits `createDashboard`. |
| M2.16, M2.17 | Admins read `getClusterOverview` and `queryClusterMetrics` independently. Use `listCatalogReleases` and `listAdminImages` for the image picker. | `enableImageRelease` starts an operation. `updateImage` returns the updated image. Follow the image catalog flow above. |
| M2.48–M2.50 | Use `listPeeringCandidates` for creation and `listPeerings` for existing links. Resolve each endpoint with authorized `getVpc` data for its project, name and CIDR. The existing peering contains references, so a missing range needs a read before M2.49. | Keep candidate eligibility separate from existing links. Require member access for writes. Confirm both endpoints in M2.49, call `deletePeering` by peering ID, then refresh on 204. |

For Cube logs in M2.13, use `getCubeLogs` for the same Cube and range. Keep search, Follow new lines and Download individually operable at narrow widths and zoom. Use bounded pages and a bounded live buffer. Pausing keeps scroll and selection steady. Mark a dropped connection and resume within the authorized log scope.

## MVP 3 transitions

### Personal tokens and IAM accounts

| Screens | Read and scope | Write or local action |
| --- | --- | --- |
| M3.1–M3.4, M3.12–M3.15 | `listMyTokens` supplies the signed-in user’s token metadata. Resolve M3.13 by token ID and show current state, project scope and expiry. | Opening the menu or details is local. On explicit submission, `createMyToken` returns `ApiTokenSecret` for M3.4. M3.14 uses the selected token ID for revocation. |
| M3.5–M3.8, M3.16–M3.22 | Project viewers read `listIamAccounts`, `getIamAccount` and `listMembers`. Only owners can read `listIamTokens` or manage IAM accounts and tokens. A hidden token list gives no evidence of a zero count. | M3.16 is local. Use `createIamAccount` for creation and the current account ETag for `updateIamAccount` or `deleteIamAccount`. Scope token writes by project and IAM account. |

M3.6 starts with token issuance unchecked. When selected, require an explicit token name and lifetime, show the account’s project and explain one-time disclosure. The example uses a 90-day lifetime. Omit `first_token` when unchecked. After an uncertain response reconcile the account and named token before offering revocation and replacement. Never automatically issue another token.

M3.4 and M3.21 display `ApiTokenSecret.secret` only from the creating response. M3.6 may supply it through `IamAccountCreated.first_token`. If absent, go straight to M3.7. Announce copy success only after the clipboard write succeeds. On failure keep the value available for manual copy until dismissal. Clear it on exit or scope change and exclude it from URLs, logs, history, toasts and saved drafts.

- From M3.2, M3.12 illustrates the focused Details action, M3.13 shows safe token metadata and M3.14 confirms revocation for the selected token with its actual project scope and caller impact. Cancel leaves the row unchanged. On a successful `revokeMyToken` refresh M3.2 and disclose the result once. An expired token appears as Expired and opens M3.15 for replacement guidance. Use the server expiry and revocation status.
- M3.5 or M3.16 → M3.7 for the current project and IAM account. M3.17 edits, M3.18 disables and M3.19 confirms permanent removal. After a successful change refresh the record or return to the list for deletion. An IAM token acts within the account's current project and role.
- M3.20 → M3.21 for one-time disclosure of a newly created IAM token, then back to M3.7. An optional first token from M3.6 uses the same disclosure and return. M3.22 confirms revocation of one token and its impact. Cancel restores the token row. `revokeIamToken` success refreshes M3.7. Use the M3.15 expiry guidance scoped to the IAM project for an expired IAM token. Never expose a previous token value.

### CLI authorization and status

M3.9 opens M3.10 as help. The CLI calls `requestDeviceCode` and displays the verification address and user code. The browser opens M3.11 with that user code. Read the signed-in identity from `getSession` and challenge details from `getDeviceApproval`. Show the matching code, device, requested scope, token lifetime and expiry as provided. Explain any unavailable details and never substitute an example scope.

| M3.11 action or event | Browser behavior |
| --- | --- |
| Allow | Send `approveDevice` once for the reviewed code. Only a successful 204 opens M3.23. The CLI still has to exchange the code. |
| Deny | Send `denyDevice` once for that code. Only a successful 204 opens M3.24. |
| Close or Escape | Dismiss without a write or outcome announcement. The pending challenge can still expire. |
| Expired or lost challenge | Prevent approval and offer M3.25 to restart from the CLI. A transient read error offers retry. |

Only the CLI holds the device code and calls `pollDeviceToken`. Honor the polling interval and `slow_down`, wait on `authorization_pending` and stop on `access_denied` or `expired_token`. Approval authorizes one token exchange. Store the token only after that exchange succeeds. The issued token appears under M3.2 and revocation takes the personal token path above.

M3.26 shows accepted operation status by the operation ID given to the CLI. Terminal and dashboard read the same authorized operation and terminal result. After interruption, resume the existing operation by ID.

## Flow inheritance

The inventory distinguishes literal diagram endpoints from screens that inherit a flow. The following table assigns the other references to their owning states. Open the parent at the same resource scope, perform the action or tab selection described by the screen and return to the parent after a cancel or dismissal. For progress screens, resume by operation ID and return to the resource or collection after reconciliation. Kit boards provide reusable visual and interaction references. Dark boards use the same routes and behavior as their light references.

| Milestone | Screens | Owner |
| --- | --- | --- |
| MVP 1 | P1, P2, F1, F2, F3, F4, F5, F6, F7, I1, I2, I3 | [Foundations and screen library](../ux/README.md) |
| MVP 1 | D1 | [G1 Sign in](../screens/account/README.md#g1) |
| MVP 1 | D2 | [G6 Project dashboard](../screens/account/README.md#g6) |
| MVP 1 | D3 | [G7 Services menu](../screens/account/README.md#g7) |
| MVP 1 | D4 | [C1 Orbs](../screens/compute/README.md#c1) |
| MVP 1 | D5 | [C12 Orb details](../screens/compute/README.md#c12) |
| MVP 1 | D6 | [C15 Observability](../screens/compute/README.md#c15) |
| MVP 1 | D7 | [O1 Metrics explorer](../screens/operations/README.md#o1) |
| MVP 1 | D8 | [C5 Create Orb](../screens/compute/README.md#c5) |
| MVP 1 | D9 | [A1 Cluster overview](../screens/admin/README.md#a1) |
| MVP 1 | D10 | [T2 Side menu](../screens/shared/README.md#t2) |
| MVP 1 | G17 | [G6 Project dashboard](../screens/account/README.md#g6) |
| MVP 1 | G20, G21, G27 | [G15 SSH keys](../screens/account/README.md#g15) |
| MVP 1 | G22 | [G4 Create project](../screens/account/README.md#g4) |
| MVP 1 | G23, G24, G25, G26, G28 | [Projects, notifications and operations](#projects-notifications-and-operations) |
| MVP 1 | C2, C3 | [C1 Orb collection](../screens/compute/README.md#c1) |
| MVP 1 | C13, C14, C21, C22, C24, C25, C34, C35, C36, C37, C51 | [C12 Orb details](../screens/compute/README.md#c12) |
| MVP 1 | C32 | [A16 and image catalog](README.md#flow-11) |
| MVP 1 | C33 | [C7, C8 placement and devices](README.md#flow-4) |
| MVP 1 | C38, C48, C52 | [C31 Failed Orb](../screens/compute/README.md#c31) |
| MVP 1 | C39, C40 | [C27 Move](../screens/compute/README.md#c27) |
| MVP 1 | C41, C42 | [C26 Resize](../screens/compute/README.md#c26) |
| MVP 1 | C43 | [C23 Snapshots](../screens/compute/README.md#c23) |
| MVP 1 | C44, C45, C46 | [Orb lifecycle](#accepted-writes) |
| MVP 1 | C49, C50 | [Create an Orb](README.md#flow-4) |
| MVP 1 | C53 | [C30 Orb Unknown](../screens/compute/README.md#c30) |
| MVP 1 | S2, S3, S22 | [S1 Volumes](../screens/storage/README.md#s1) |
| MVP 1 | S4, S5, S11, S12, S13, S14, S17, S23, S24, S25, S26, S27, S35, S36 | [S3 Volume details](../screens/storage/README.md#s3) |
| MVP 1 | S15, S16, S28, S29 | [S6 Snapshots](../screens/storage/README.md#s6) |
| MVP 1 | S18, S19, S20, S30, S31, S32, S37 | [S8 Backups](../screens/storage/README.md#s8) |
| MVP 1 | S21, S33, S34 | [Restore from a backup](#restore-from-a-backup) |
| MVP 1 | N3, N13, N16, N17, N18, N19, N20 | [VPC collection, detail and sharing](README.md#flow-6) |
| MVP 1 | N21, N22, N23, N24, N25 | [Security groups](README.md#flow-6) |
| MVP 1 | N26, N28, N29 | [N9 Pseudo public IPs](../screens/network/README.md#n9) |
| MVP 1 | N31 | [N10 Virtual IPs](../screens/network/README.md#n10) |
| MVP 1 | N32, N33, N34, N35 | [DNS records](README.md#flow-6) |
| MVP 1 | O17, O18, O19 | [O1 Metrics explorer and dashboards](../screens/operations/README.md#o1) |
| MVP 1 | O20, O21, O22, O23, O24 | [O6 Alert policies](../screens/operations/README.md#o6) |
| MVP 1 | O25 | [O8 Incident](../screens/operations/README.md#o8) |
| MVP 1 | O26 | [O9 Activity](../screens/operations/README.md#o9) |
| MVP 1 | O27, O28, O29 | [O10 Project members](../screens/operations/README.md#o10) |
| MVP 1 | O30 | [O15 Project settings](../screens/operations/README.md#o15) |
| MVP 1 | A2 | [A1 Cluster overview](../screens/admin/README.md#a1) |
| MVP 1 | A39, A40, A41, A43, A44, A75, A76, A77 | [Node details](README.md#flow-7) |
| MVP 1 | A42 | [A4 Add node](../screens/admin/README.md#a4) |
| MVP 1 | A45, A46, A47 | [A8 Storage pools](../screens/admin/README.md#a8) |
| MVP 1 | A48, T18 | [Cluster settings and recovery](README.md#flow-7) |
| MVP 1 | A49, A50, A51, A52, A53 | [A11 Users](../screens/admin/README.md#a11) |
| MVP 1 | A54 | [A13 Sign-in settings](../screens/admin/README.md#a13) |
| MVP 1 | A55 | [A14 Project defaults](../screens/admin/README.md#a14) |
| MVP 1 | A56, A57, A58, A59 | [A15 Sizes](../screens/admin/README.md#a15) |
| MVP 1 | A60, A61 | [A17 Recipes](../screens/admin/README.md#a17) |
| MVP 1 | A62, A63 | [A18 Devices](../screens/admin/README.md#a18) |
| MVP 1 | A64, A65, A66, A67, A68, A69 | [A19 Network settings](../screens/admin/README.md#a19) |
| MVP 1 | A70, A71 | [Backup administration](#backup-administration) |
| MVP 1 | A72 | [A22 Cluster audit log](../screens/admin/README.md#a22) |
| MVP 2 | M2.18, M2.19, M2.20, M2.21, M2.22 | [MVP 2 flow 1 · Tailscale](#mvp-2-transitions) |
| MVP 2 | M2.23, M2.24, M2.25, M2.26, M2.27, M2.28 | [MVP 2 flow 2 · Cloudflare Tunnel](#mvp-2-transitions) |
| MVP 2 | M2.29, M2.30, M2.31, M2.32, M2.33, M2.34, M2.35, M2.36, M2.37 | [MVP 2 flow 3 · Sparks](#mvp-2-transitions) |
| MVP 2 | M2.38, M2.39, M2.40, M2.41, M2.42, M2.43, M2.44, M2.45, M2.46, M2.47 | [MVP 2 flow 4 · Cubes](#mvp-2-transitions) |
| MVP 3 | M3.12, M3.13, M3.14, M3.15 | [Personal token states](#personal-tokens-and-iam-accounts) |
| MVP 3 | M3.16, M3.17, M3.18, M3.19, M3.20, M3.22 | [M3.7 IAM accounts](#personal-tokens-and-iam-accounts) |
| MVP 3 | M3.26 | [CLI operation status](#cli-authorization-and-status) |
| Rename | rename-orb, rename-spark, rename-cube, rename-subnet | [Rename from resource detail or row actions](README.md#resource-names) |

## A14 project actions

[Try all seven rows](../projects.html). The project name opens the overview (G6). Use the same icons and visible labels as the T6 project menu for Members (O10) and Quotas (O13). Label the buttons “View members” and “View quotas” on hover and keyboard focus. Include the project name in each accessible label.

Follow the [shared row action rules](../dashboard.md#row-actions). A14 shows Members and Quotas with labels, then icons alone. If two buttons cannot fit, the menu lists Members and Quotas. G3 and G5 use the same read-only shortcuts where permitted. The name opens the overview.

The preview assumes access to each project and shows example summaries. Use the selected project ID and check access before showing details. Escape or Back to projects closes the overlay and returns focus to its trigger. Preserve the filter, sort order, page and unsaved defaults.

## Sign-in methods

[Interactive preview](../sign-in.html) · [Flow 2](README.md#flow-2) · [Implementation rules](../handoff.md#personal-sign-in-methods-d-30)

G1 offers password and configured SSO. Use a generic G2 error for failed password sign-in. An outage message can suggest a password only if permitted. Never infer an account’s methods from an email address.

In G14, read the signed-in person’s methods and provider availability. The origin filter in A11 only describes how an account was created.

| State | Password | SSO |
| --- | --- | --- |
| Password only | Change password | Link SSO when configured |
| Linked without a password | Set password after fresh SSO verification | Connected, keep this last method |
| Both | Change password | Unlink SSO after password verification and confirmation |
| SSO required | Explain the policy and hide password actions | Required, hide unlink |

Use inline panels inside G14. Explain that linking keeps projects and roles. On conflict say “This SSO identity is already linked to another account.” Keep the other account private. On cancellation, expired proof, identity mismatch or an unavailable provider, discard secrets and keep the original methods. Offer a fresh attempt. Return keyboard focus to the initiating control. A callback for linking or setup returns to Profile. Only ordinary sign-in goes to Projects.

G18 asks for the current local password only on change. After SSO verification, first setup asks for a new password and confirmation. Require 12 characters. In G19, identify the mismatch inline and focus confirmation without sending a request. On success, refresh the account and announce the result. Recheck policy on any conflict.

In A11 and A12, show both method badges when available. Show SSO required when enforced, including when a local password still exists. A50 creates a password login. A51 resets an existing permitted password and keeps SSO linked. A52 affects all sessions and methods. A49 opens deletion for eligible disabled accounts. A53 removes the Nephos account and its bindings without deleting the provider account.

A12 requires a usable provider and linked identity to enforce SSO. Keep a password-capable admin. In A13 and A54, block disabling or replacing an issuer if it strands people. Keep saved settings active, explain how to review affected users and preserve the draft. Changing the provider never transfers identities.
