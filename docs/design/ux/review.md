<!-- Records design evidence, open defects and acceptance criteria across the console. -->

# Console design audit

[Implementation guide](README.md) · [Individual screen evidence](inventory.md) · [Interaction contracts](../dashboard.md)

## Coverage

The static review covers 304 MVP 1 boards (282 product states, 12 kit references and 10 dark variants), 50 MVP 2 boards, 26 MVP 3 boards and four rename drawers. All 384 have a review case. The source scan found 340 connections across 18 flows. Published copies checked against their matching exports were byte-identical. PDFs and contact sheets are derived views. The standalone repo carries MVP 1 plus selected later examples.

The first pass flagged 155 potential contrast issues, 20 boards with oversized text boxes and 13 atypical raster dimensions. These were candidate screens, with overlapping sets. After correction, all 381 re-exported boards measured 1444 × 904 including the draw.io border. No automated flags remained. The review included a full-resolution raster comparison, 13 visual contact sheets and selected full-size checks. Compare the current [screen evidence](inventory.md) to that baseline. The scan checks text geometry, family declarations and dominant local backgrounds where foreground ink is detectable. A modal scrim dims the inert base layer. The scan checks that layer's contrast on the base view and checks active overlay text separately.

## Corrections and verification

[Add node](../add-node.html) defaults to host discovery and confirmation. A81 and A82 support optional automation. A4 shows a token-only command. The staged librsvg PDF verified IBM Plex Mono on the command and Inter on labels. A6 keeps A5’s four cards and six charts beneath the quorum alert. A7, A43 and A44 retain this background. Reviewed at 1444 × 904. The revised previews still need browser, keyboard and live enrollment checks.

A9 and A48 preserve the read-only service addresses. The segmented example uses IBM Plex Mono for the addresses and Inter for the labels in the staged vector proof. A3 and A40 explain the network checks for stand-ins.

A subsequent review of [A9 and A48](../dashboard.md#cluster-settings) caught a missing bottom gutter inside the control-node panel. The original scan checked the outer board and missed the nested table. The added check detects both original failures and verifies the 16 px inset on the corrected pair. A9 shows valid defaults. A48 alone illustrates the rejected lease draft.

| Area | Change | Verification |
| --- | --- | --- |
| [Color and layout](../screens/foundations/README.md) | F1 uses darker light-theme hints and brighter dark-theme hints, readable warning and success labels, and stronger control boundaries. P1, F2 and F4 distinguish desktop density from 44 px touch targets. | Hint on white 5.40:1, success on tint 5.25:1, warning on tint 5.58:1. Input borders on their panels reach 3.93:1 in light mode and 5.44:1 in dark mode. |
| [Destructive actions](../flows/transitions.md#delete-an-orb) | F7, A7, A33, O16 and C29 show empty confirmation inputs. C29 starts with both disk deletions unchecked. Flow 5 routes acceptance into C47. | Check the current deletion policy and retain every eligible unchecked disk via `keep_volume_ids`. A rejected or cancelled confirmation cannot trigger progress. |
| [Forms and overlays](../ui-review.md) | Constrained helper text inside the board. Separated the Cube follow control from Download. Removed the duplicate Import layer on A36 and bounded side menu shadows. | Compare S10, M2.13 and related drawers with the underlying views. The A4 vector proof verifies Inter on labels and IBM Plex Mono on the command and token flag. |
| [Navigation](../flows/transitions.md) | All 10 tab groups reference shared views. Across 384 boards, 171 have direct diagram references and 213 inherit an owner. | The inventory generator rejects missing tab references, missing owners and duplicate inheritance. |
| [Projects](../../../web/app/projects/page.tsx) | Same-page refresh retains authorized content while pending. The feature restores safe filter, cursor position and selection, clears stale rows after failures, and handles access changes. Shared controls provide loading, retry and toast feedback. | Test delay, navigation, expiry, identity change, empty collections and duplicate names. Opaque cursors stay in memory. Deep page restoration is bounded. |
| [Node](../node.html) and [naming](../naming/index.html) | The node preview uses real keyboard tabs with history and a scrollable board. Naming uses the UTC clock, selectable demo records and recovery scenarios. | Chromium at 320, 390, 768, 1024 and 1440 CSS pixels covered light and dark mode, focus, navigation, collisions, stale drafts and retries. |

**Verification boundary.** Full-resolution automated checks and visual review of reference sheets cannot establish pixel-perfect behavior of a running console. Test each implemented route with assistive technology, real API responses, live operations and physical touch devices. The dashboard currently implements only a subset of the designed states.

## Grouped interaction review

The review compared shared layouts and the active dialog or drawer against their [flow contracts](../flows/transitions.md). Text behind the dimmed layer does not count as confirmation evidence. The inventory groups 47 confirmation, 43 operation, 56 recovery and four one-time disclosure cases. A primary case can contain several interactions. These counts describe static coverage. Runtime compliance requires separate tests.

| Rules and screens | Risk found in the earlier reference | Acceptance check |
| --- | --- | --- |
| 2, 5, 10–12 · [C3](../flows/transitions.md#orb-bulk-actions) | The toolbar offered six actions while the direct operation list named only Start and backup configuration. | Exercise all six choices on running, stopped and unknown Orbs. Review eligible and skipped targets before continuing. Simulate one rejected write and one accepted job. Retry only the failed target after reconciliation. |
| 5, 7, 9, 11, 12 · [S10, S21, S33, S34](../flows/transitions.md#restore-from-a-backup) | The replacement dialog omitted the affected disk list and the progress example only described a new Orb. | Verify the replacement example keeps `web-1` and its restore point through failure. S21 lists `web-1-root` (20 GiB). Repeat with two different disks and each mode. An unknown source cannot enter Replace. On a failed overwrite, surface actual disk state before retry. |
| 2–7, 14, 15, 18 · [Shared operation panels](../flows/transitions.md#accepted-writes) | The 39 panels sharing the Operation details layout lacked a visible operation identifier and a way to reopen the job. A27 and A28 already provided View operation. | Verify Operation ID and View operation refer to the same authorized job. Exercise C40, S31, S34 and M2.40 with and without an error request ID. A reconnect must preserve the job and announce its final outcome once. |
| 8, 11, 17, 20 · [M2.20, M2.26, M2.49](../flows/transitions.md#mvp-2-data-and-permissions) | The disconnect dialogs omitted replicas and advertised ranges, affected hostnames or both endpoint ranges. | Review each affected set inside its dialog. Try several pages of long hostnames, identical VPC names in different projects, a partial read and a changed ETag where supported. Keep Cancel and the final action reachable at narrow widths. |
| 8, 9, 11 · [S9](../screens/storage/README.md#s9) | Disk checkboxes and a fixed run time implied a disk exclusion and schedule that the default policy could not express. | Compare the read-only disk list with the next verified point after a disk is attached. For a Tuesday at 14:20 UTC enablement, verify that the daily interval previews Wednesday at 14:20 UTC and Monday cron previews Monday at 03:00 UTC. Repeat with Start now off and on and compare the saved mode and returned next run. |
| 9, 11, 16 · [M2.48](examples/M2.48-vpc-peering.png) | Two projects' candidates could have identical VPC names and ranges. | Select each example by keyboard. Check that the accessible radio name includes project, VPC and CIDR. Check the posted VPC UUID and both resulting routes. |
| 8, 9, 11 · [M3.6](examples/M3.6-create-iam-account.png) | The first token was selected by default and the form omitted lifetime. | Test account creation alone, with a dated token and with an explicit no-expiry choice. Check the one-time result and token list. Lose the reply and verify the token can be identified and revoked from the list. |
| 2, 7, 11, 16 · [M3.11, M3.23–M3.25](../flows/transitions.md#cli-authorization-and-status) | A Cancel label obscured the difference between explicit denial and dismissal. | Test Allow, Deny, Close, Escape, expiry and a failed submission. Only Allow and Deny send writes. Display an outcome only after it is known. Verify the terminal handles pending, refusal, expiry and exchange separately. |

Use the [screen handoff guide](README.md#start-from-a-screen-id) when testing another consumer of a shared pattern. Vary names, IDs, scopes, roles and response timing. Record any remaining differences between the implementation and the flow.

## Interaction cases

The case column in the inventory assigns the main interaction for each ID. Use the 20 checks below across the entire screen, including its shell, nested forms and overlays. These additional checks target each case's most likely failure.

| Case | Acceptance test |
| --- | --- |
| Kit | Compare F1–F7 and I1–I3 with an actual consumer in each theme. Apply current behavior where P1 or F2 conflicts with it. |
| Collection | Try zero, one and multiple pages. Filter, sort, select, change pages, bulk act, return and revoke access. Verify selection scope and partial failures. |
| Monitor | Hold one metric request open. Other panels and time controls stay usable. Check no data, stale readings, units and keyboard access to series values. |
| Detail | Deep-link a tab, refresh it, change resource and return. Bound streaming logs, preserve scroll when paused and distinguish offline from zero. |
| Navigate | Open by keyboard and touch. Verify focus order, Escape, selected state, destination and return. Hover must have an equivalent. |
| Edit | Compare first open, edited, conflicting, submitting and failed states. Retain valid input, explain disabled actions and prevent duplicate writes. |
| Secret | Exercise copy, failure and exit. Never place the value in feedback, logs, navigation state or saved drafts. Verify expiry and one-time disclosure. |
| Confirm | Verify impact, identity, safe cancellation, scope and pending state. Change permissions while open. A cancelled dialog sends no write. |
| Operation | Delay, disconnect, reconnect and revisit. Keep other work usable, deduplicate completion and reconcile the operation ID before retry. |
| Recover | Distinguish empty, filtered, denied, missing, stale and failed. Verify the offered action resolves the actual cause without leaking hidden data. |

## The 20 checks

| Rule | Evidence and decision |
| --- | --- |
| 1. Visual consistency | F1–F3 and I1–I3 define tokens and assets. G3 uses the shared theme. Compare D1–D10 to their light counterparts using one implementation. |
| 2. Immediate feedback | F3 and F7 cover buttons and results. Exercise every action by click and keyboard. Reflect the action immediately, guard duplicate submission and restore the control after failure. |
| 3. Never freeze | T7 shows loading. Reserve final geometry, announce the busy region and expose timeout recovery. A busy button alone cannot explain a long-running job. |
| 4. Non-blocking UI | G6, A1 and M2.7 contain independent panels. Test one delayed dependency at a time. Keep unrelated content interactive and retain valid data during refresh. See G3 above. |
| 5. Resource lifecycle | C11, C30–C31, S22–S34 and M2.30–M2.47 distinguish transitions. Render server state with text. Separate unreachable, unknown and stopped. Show stale timestamps. |
| 6. Asynchronous first | G23–G28 and T14 establish background operations. Allow navigation after acceptance. Resume by ID, distinguish queued cancellation from refusal, reconcile unknown outcomes and announce the final result once. |
| 7. Error transparency | T10 gives cause, impact, recovery and request ID. G3 distinguishes access, response and connection failures. C9 needs field-specific errors. State what is known, preserve the draft and avoid inventing a cause. |
| 8. Progressive disclosure | C5–C8 and A78–A79 separate advanced choices. Verify switching modes preserves relevant input and excludes hidden invalid fields from submission. Keep cost, risk and required choices visible. |
| 9. Sensible defaults | S10 favors a new Orb. C5 and D8 use the documented optional naming path. Keep policy defaults editable. Avoid arbitrary names, first-row selections and invented schedules. |
| 10. Resource management | F4, C1–C4 and T8–T9 cover the list states. G3 filters one page only. Label scope accurately. Use supported server query parameters, stable sorting, pagination and permission-aware bulk actions. |
| 11. Safety by design | C29, S21, O16, M2.35 and M3.22 require target-specific review. Show irreversible effects before execution. Keep safe cancellation and revalidate the selected resource and permission. |
| 12. Context preservation | T15 covers unsaved edits. G3 uses account-scoped history. Restore safe filters, tabs, sort, page, focus and non-sensitive drafts within the same account and project. Clear on scope change or explicit discard. |
| 13. Performance first | G3 reads session and projects on each page. Measure request counts, avoid redundant session work without weakening access checks, abort obsolete reads and verify no layout jump during refresh. |
| 14. Toast notifications | F7 and T14 cover action feedback. Use one provider for success, error, warning and info. Pause dismissal on focus or hover. Keep errors actionable and persistent. Avoid duplicating inline announcements. |
| 15. Observability | G23, C24, A22, A72 and A77 expose history. Link jobs to permitted events and audit records with timestamp, actor, target and request ID where available. Redact secrets. |
| 16. Accessibility | P1 and T16 describe intent. Check the updated contrast and target sizes in the running UI. Test visible focus, labels, keyboard alternatives, live regions, dialog focus return, reduced motion and screen reader reading order. |
| 17. Scalability | F4 and M2.13 need bounded pages and log buffers. Stress long names, thousands of resources, many projects and continuous events. Keep selected scope and navigation visible. |
| 18. Reusable patterns | N02 defines shared owners. Extend the existing controls and feedback modules. Verify imports and shared variants before accepting a screen. Keep one shell, provider and feature data owner. |
| 19. Custom UI components | No native alert, confirm or prompt calls found in the inspected dashboard and previews. Use styled semantic controls inside shared components. Test menus, pickers and dialogs for browser-default appearance and keyboard operation. |
| 20. Layout and placement | Recheck the corrected boxes, especially F3, O11, S10 and the Cube log toolbar. Verify drawers, sticky actions, tables and toasts across widths with zoom, long content and the software keyboard open. |

## Transition checks

- **MVP 1 flows 1–3 and 8** cover navigation and account context. Check G11 All notifications and the G23 → G24 → G25 or G26 cancellation path. G28 is the empty operation list.
- **Flows 4–7 and 11** use explicit handoffs from accepted writes to progress. Check C11 backups, S3 observability and activity, N3 activity, N7 outbound rules and attached Orbs. Exercise S10 → S21 before overwriting disks and A21 → A78 or A79 with cancel and return.
- **Flows 9–10** cover the O1 query editor and a distinction between panel failure, page failure and an action toast.
- **MVP 2 flows 1–5** cover disconnect and removal impact, M2.30–M2.31 launch failure, M2.39–M2.40 deployment failure and M2.50 overlapping ranges. Check M2.10 observability, console and activity, plus M2.13 details, observability and activity.
- **MVP 3 flows 1–2** cover token revocation and expiry. Verify M3.7 account details and activity, M3.10 macOS and Windows instructions and M3.23–M3.25 approval, refusal and timeout.

Use [the transition contracts](../flows/transitions.md) for each destination, parameters, recovery and return behavior. Keep the flow diagram and the task acceptance checks aligned when behavior changes.
