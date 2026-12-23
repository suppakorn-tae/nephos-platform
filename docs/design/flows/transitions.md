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

- After every successful local or SSO sign-in, open G3 Projects at `/projects/` with no selection. This applies to administrators and users with zero, one or multiple memberships. Never reopen a previous project on sign-in. An empty list stays on G3. Administrators can open Administration directly. After project creation, refresh G3. Enter G6 only when the user explicitly chooses a project and its membership is revalidated. Use G17 when the project is read-only. Create from G4, return to G3 on cancel, show G5 on limit and G22 on a name conflict. G9 switches project scope and clears obsolete requests and selections.
- G11 Unread and All share the notification panel. Keep its paging and read cursor behavior under [Events G11](../handoff.md#acceptance-tests). From the project Operations navigation or an accepted project write, open [G23](../screens/account/README.md#g23) with the authorized project and optional state or target filter. Select an operation by ID. G28 is the empty filtered list and Clear filter returns to G23.
- G23 → G24 when a member requests cancellation of a queued operation. Keep job dismisses the dialog and returns focus without a write. Cancel job calls `cancelOperation` once. A confirmed cancellation refreshes G23 and shows the job as Cancelled. A 409 race opens G25 with a refreshed status and returns to tracking. G26 presents a successful terminal result. Failed jobs use the same detail layout with the failed step, safe recovery and request ID when available.

### Accepted writes

For a 202, use the returned operation ID and observed state to track work. Keep the resource and job reachable from the originating surface and Operations. Resume with `getOperation`, authorized events and `waitOperation` after a dropped stream. Update the resource only after reconciling its current state. Reconcile an uncertain result before retrying. Use T14 once on completion, with the link to the result or recovery. A write with a synchronous response refreshes its owning view after success.

| Origin | Acceptance and result |
| --- | --- |
| Flow 4 Orb create | `createOrb` → C10 for a generated key and C11 for accepted progress. Finish at C12 or C31 using the assigned Orb ID. C9 is a pre-acceptance refusal and returns to the create draft. |
| Flow 5 Orb lifecycle | C25, C26, C27 and C34 enter the matching stop (C44), resize (C41), move (C39) or restart (C46) progress. C42 returns to the stop or restart choice. C40 tracks interrupted movement before any retry. Start uses C45. C38 retries a failed placement via C48. |
| Flow 5 volumes and snapshots | S2/S12 → S22/S23, S4/S13 → S24/S25, S5 → S26, C23 → C43 and S14/S15/S7 → S27/S28/S29. A successful operation refreshes the active volume, snapshot or Orb scope. Return to the list when the target was deleted. |
| Flow 5 backups and restore | S19 → S30, then refreshed S8 on success or S31 on failure. S20 → S32, then refreshed restore points. S10 enters restore review as described below. |
| Flow 6 networking | Use the accepted job panel for endpoints that return 202. On synchronous success, refresh the current VPC, group or network collection and retain its scope. N15, N16, N18, N20, N25 and N35 keep the prior context and expose the relevant constraint. |
| Flow 7 cluster | A7 → A43 on acceptance and A44 if blocked. A70 tracks a database copy. A71 keeps the backup destination and explains recovery from full storage. Cluster operation IDs require admin scope. |
| Flow 11 image catalog | `refreshImageCatalog` returns 204 and reloads A16 using the verified catalog. On failure A34 retains the last verified list. `enableImageRelease` → A27 on acceptance, A28 on verification failure and the updated A16 version on success. A29/A30 use the accepted job for `createImage` and any required `uploadImageFile`. A37 opens after a successful import with the new image disabled. Verify actual completion before publishing an image. |

### Delete an Orb

[C1](../screens/compute/README.md#c1) row action or [C12](../screens/compute/README.md#c12) More → [C29](../screens/compute/README.md#c29) → [C47](../screens/compute/README.md#c47) → reconcile Orbs, Volumes and network allocations.

1. Load the selected Orb, current ETag and attached root and data volumes with their current deletion policies. Start the name field blank and the optional disk deletion controls unchecked. List each affected volume by kind, name and size. Show the pending Keep or Delete result before submission.
2. Apply [DeleteOrbRequest](../../../api/nephos-api.yaml#L13878). Put each retained volume ID in `keep_volume_ids`, including an unchecked volume whose stored `delete_with_workload` is true. A checked volume is eligible for deletion only when its stored policy is true. A stored false policy keeps the volume even if its ID is omitted. Show that retained outcome and give the reason if removal is unavailable here. For an unknown policy, refresh before allowing a deletion decision and keep the volume if it cannot be verified.
3. Enable Delete only after the current name matches exactly, permissions are current and the impact has been resolved. Cancel or Escape returns focus without a write. Submit `deleteOrb` with the ETag and explicit keep IDs. A stale response refreshes the target and requires a fresh impact review and name confirmation.
4. On 202, enter C47 with the returned operation ID. A disconnected node can delay execution. Keep the pending operation visible and report the last observed step. On success reconcile the Orb list and show retained detached volumes. On failure keep the failed step, request ID and actual resource state, then offer recovery based on those observations.

### Restore from a backup

[S10](../screens/storage/README.md#s10) defaults to a new Orb. Review the backup, destination and restored disks before submitting. Selecting Replace opens [S21](../screens/storage/README.md#s21), which names the current Orb and each disk it will overwrite. Explain the stop and loss of the current disk contents. Recheck the target, permission and current restore eligibility. Cancel returns to S10 with the selected restore point and sends no write. An unknown or unreachable source stays on the new-Orb path until the replacement preconditions can be confirmed.

Send `restoreBackup` with the selected mode and idempotency key after its review. On 202, show S33 with the operation ID. On success open the new or restored Orb and refresh its disks. On failure show S34, preserve the restore point and reconcile the status before a deliberate retry.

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
| 5 · VPC peering | N3 → M2.48 Peering for the selected VPC. Use `listPeeringCandidates` and show both project scopes and CIDRs. Require membership in both owner projects and recheck the ranges on submit. Show M2.50 when the ranges overlap or the API reports an overlap after selection. Return to the chooser with the local VPC selected. Remove opens M2.49 with both VPCs, CIDRs and loss of reachability via the peering. Cancel returns to M2.48. A successful `deletePeering` refreshes the authorized peering list. |

For Cube logs in M2.13, use `getCubeLogs` for the same Cube and range. Keep search, Follow new lines and Download individually operable at narrow widths and zoom. Use bounded pages and a bounded live buffer. Pausing keeps scroll and selection steady. Mark a dropped connection and resume within the authorized log scope.

## MVP 3 transitions

### Personal tokens and IAM accounts

- From M3.2, M3.12 opens row actions, M3.13 shows safe token metadata and M3.14 confirms revocation for the selected token with its actual project scope and caller impact. Cancel leaves the row unchanged. On a successful `revokeMyToken` refresh M3.2 and disclose the result once. An expired token appears as Expired and opens M3.15 for replacement guidance. Use the server expiry and revocation status.
- M3.5 or M3.16 → M3.7 for the current project and IAM account. M3.17 edits, M3.18 disables and M3.19 confirms permanent removal. After a successful change refresh the record or return to the list for deletion. An IAM token acts within the account's current project and role.
- M3.20 → M3.21 for one-time disclosure of a newly created IAM token, then back to M3.7. An optional first token from M3.6 uses the same disclosure and return. M3.22 confirms revocation of one token and its impact. Cancel restores the token row. `revokeIamToken` success refreshes M3.7. Use the M3.15 expiry guidance scoped to the IAM project for an expired IAM token. Never expose a previous token value.

### CLI authorization and status

M3.10 → `requestDeviceCode` from the CLI → M3.11 via the user verification code. Show the signed-in account, requested scope and matching code. Approval calls `approveDevice` and goes to M3.23. Explicit refusal calls `denyDevice` and goes to M3.24. An expired challenge, including a lost pending challenge after leader change, offers the M3.25 restart path. The three outcomes must be distinct in both browser and terminal. An approval authorizes one token exchange. The terminal honors the polling interval and `slow_down`, waits on `authorization_pending`, stops on `access_denied` or `expired_token`, and stores the token only after a successful `pollDeviceToken`. Return to the CLI after browser completion. The issued token appears under M3.2 and revocation takes the personal token path above.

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
| MVP 1 | G18, G19 | [G14 Profile](../screens/account/README.md#g14) |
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
| MVP 1 | A49, A50, A51, A52, A53 | [A11 Local users](../screens/admin/README.md#a11) |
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
| MVP 3 | M3.16, M3.17, M3.18, M3.19, M3.20, M3.21, M3.22 | [M3.7 IAM accounts](#personal-tokens-and-iam-accounts) |
| MVP 3 | M3.26 | [CLI operation status](#cli-authorization-and-status) |
| Rename | rename-orb, rename-spark, rename-cube, rename-subnet | [Rename from resource detail or row actions](README.md#resource-names) |
