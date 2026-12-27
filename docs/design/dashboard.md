<!-- Defines interaction, layout and data boundaries for the Nephos dashboard. -->

# Dashboard behavior across MVP 1–3

[Implementation workflow and design audit](ux/README.md) · [Screen and operation inventory](ux/inventory.md)

[Review typography, control placement and screen exports](ui-review.md) before accepting a visual change.

[Resource naming flows and acceptance checks](naming/README.md) · [Interactive preview](naming/index.html)

Use [G3 Projects](screens/account/G3-projects.png) and the [read-only directory](../../web/app/projects/page.tsx) as the first example. The desktop guide sets the visual hierarchy. Keep all core actions and information reachable at every width.

## Cluster settings

[A9 saved configuration](screens/admin/README.md#a9) · [A48 rejected timing](screens/admin/README.md#a48)

Show the Strata VIP and Nephos endpoint as read-only in A9. Use `getClusterConfig.vip_address` for Strata. For `nephos_vip`, show “Shared with Strata” only for explicit null. For an object, show its address, prefix and VLAN. If omitted, show “Unavailable”. Never send either endpoint in a settings patch. A4 always identifies the Strata destination for enrollment, even when the browser connects through the separate Nephos VLAN.

Load cluster configuration, per-node preferences and metric retention from their respective operations. A9 illustrates the default timing values and the optional dedicated Nephos VLAN. Shared addressing is the activation default. Never overwrite saved values with them. Save changes becomes available only for a valid, changed draft. Keep the rank table 16 px inside its card, including below the last row. Allow the panel to grow with node count. Align network options and their descriptions at the top and stack them at narrow widths.

Validate `lease_ms + drift_margin_ms < election_timeout_ms` using integer milliseconds, including the equality boundary. Display the calculated sum and remaining time in seconds. Explain violations inline and retain edits. On a server rejection for unsafe timing, A48 shows the rejected values. Edit timing returns focus to the lease field without resubmitting. Reconcile each operation independently and report partial success if only some writes complete.

## Backup controls

[Backups](screens/admin/README.md#a21) · [Add destination](screens/admin/README.md#a78) · [Edit backup schedule](screens/admin/README.md#a79) · [Backup policies](backup-recovery.md)

### Destinations

The primary **+ Add destination** button opens a drawer. Show **Test connection**, **Edit** and **Remove** directly when space allows. Follow the [row action rules](#row-actions) as the panel narrows. Include the destination in each accessible name. Keep actions separate from the heading.

Show fields for the chosen target only. For SMB3 use a share and write-only credentials. For USB use the host and filesystem UUID. For an existing mount use its absolute path and expected identity. Only verified external storage qualifies for system backups. A successful test applies to the current inputs. Changing the target invalidates it. Keep errors in the drawer, preserve the draft and disable submission until verification succeeds.

### Orb backup schedule

S9 shows a read-only list of included disks. Explain that every run includes the root and all data disks attached at run start, including later attachments. A member sees approved destination names and IDs only.

Distinguish intervals measured from enablement from a five-field UTC calendar expression. Show the next dated execution and time zone. For example, enabling a daily interval on Tuesday 15 December 2026 at 14:20 UTC gives Wednesday 16 December at 14:20 UTC. Monday at 03:00 UTC gives 21 December at 03:00 UTC. Start now queues one additional run without shifting either schedule. Replace the preview with the server's committed next run after save. On a stale tag preserve the draft and show the changed policy before resubmission.

### System backup schedule

**Edit schedule** opens the current policy. **Run now** uses the saved policy. **Edit settings** owns the destination, encryption recipient and retention. Keep the offline private key outside Nephos.

Choosing a suggestion fills the draft. The user can change any value before saving. Show the next occurrence in UTC immediately and announce changes. Use the same UTC interpretation for the preview and the scheduler.

| Suggestion | Editable fields | Example saved cron |
| --- | --- | --- |
| Daily at 02:00 | Time | `0 2 * * *` |
| Weekly on Sunday at 03:00 | Day of week and time | `0 3 * * 0` |
| Monthly on the 1st at 04:00 | Day of month and time | `0 4 1 * *` |

Explain skipped months when the selected day does not exist. Custom exposes a validated five-field cron expression. Keep existing custom values intact unless the user changes them. Turn off schedule stages a null cron and keeps manual runs and existing backups available. Suggestions never enable a schedule automatically.

Save schedule submits the complete policy with its current ETag. On conflict, preserve the draft and offer a reload. Cancel, Escape and Close make no changes and return focus to the trigger. Keep focus in the active drawer and use a full-width form on phones.

## Shared projects

Compare the signed-in account ID with the project creator ID. Show **Shared** next to the name when another account created the project, including when the viewer is a co-owner. Keep the role separate. Show **You** for the creator’s own projects and **Creator unavailable** for a missing creator.

Group switcher entries under **Your projects** and **Shared with you**. Show the creator alongside shared names in the switcher and active header. Select by project UUID, even when names match or descriptions are empty.

## Layout

| Viewport | Navigation and forms | Lists and details |
| --- | --- | --- |
| Phone, below 48rem | Open navigation on demand. Stack fields and actions. Use a full-width detail view. | Keep identity first. Render each row as a labeled group with its actions. Wrap long values. |
| Tablet, 48rem to below 64rem | Collapse navigation to a rail. Keep related fields together if labels fit. | Use compact columns. Move secondary details below their parent if needed. |
| Desktop, 64rem and up | Show persistent navigation. Cap content width and group related fields. | Align columns and keep actions near their targets. |

Use one DOM order across widths. Keep touch targets at least 44px tall and preserve visible keyboard focus. For a comparison matrix that needs two axes, give the matrix a named, keyboard-scrollable region. Keep the document itself within the viewport. Never hide a permission, risk warning or required field to make a layout fit.

## Row actions

[Try the A14 project list](projects.html) · [Table anatomy](screens/foundations/F4-tables.png) · [Running Orb](screens/compute/C2-orb-row-menu.png)

Choose one layout per table. Size the action column for the widest permitted combination across row states, including overflow. Keep each shared action in a fixed slot. Use the same label visibility across all rows, including after sorting, filtering or changing pages. If an action is unavailable, leave its slot empty without a focus target.

In [A11 Users](screens/admin/A11-users.png), Edit is first. Enable and Disable share the second slot. Show Reset password in the third slot for an existing password when policy allows. Show [Delete user](screens/admin/A49-local-user-actions.png) for an eligible disabled account. Leave other slots empty. [Try the sign-in methods preview](sign-in.html).

Filter actions by authorization and current resource state before laying out a row. Prioritize frequent actions, keep destructive actions last and preserve their confirmation steps. The resource name remains the details link.

1. Show up to three priority buttons with 16 px icons and visible labels. If more actions exist, reserve space for the vertical three-dot button.
2. When labels no longer fit, keep the same buttons in the same order with icons alone. Provide a text tooltip on hover and keyboard focus. Give each button an accessible name that identifies both action and target.
3. If the buttons still do not fit, move the lowest priority action into the menu first. Recalculate with room for the trigger. Keep as many direct actions as fit. When only one target fits and there are multiple actions, use just the menu. A single action stays direct.
4. Put only the remaining actions in the menu, in priority order. Never repeat a visible button there. Omit the trigger when the menu would be empty.

Measure the available action column after the data columns, panel padding and gaps. Recalculate on resize, font or language changes, and changes in access or state. Preserve the data and 32 px desktop or 44 px touch targets. Keep the menu inside the viewport. Escape closes it and restores focus to its trigger. Clicking outside dismisses it. Keep the selected resource and current filter, sort order and page when returning.

For example, [A21](screens/admin/A21-backups.png) fits three labeled actions. [C1](screens/compute/C1-orbs.png) keeps Connect, Stop and Restart visible for running Orbs. [A3](screens/admin/A3-nodes.png) fits one direct icon plus the remaining node actions in overflow. The threshold applies to row actions. Chart and page menus have their own controls.

## Motion

Use the [shared CSS tokens](../../web/app/dashboard.css). Apply motion only inside the no-preference media query. Hover and press feedback takes 120ms. A newly loaded list or panel may fade in over 180ms with up to 4px of travel. Avoid per-row delays, animating live counters and layout shifts. Never delay focus, announcements or completion until an animation ends. With reduced motion, change state immediately and retain textual loading, error and success feedback.

## Shared controls and feedback

Build these once in N02, before screen work. Use [F3 Controls](screens/foundations/F3-controls.png), [F7 Feedback](screens/foundations/F7-feedback.png), [T14 Toasts](screens/shared/T14-toasts.png) and [Flow 10](flows/README.md#flow-10) as references. Use shadcn/ui primitives and the shared dashboard tokens. Keep request lifetime, permission checks and field rules in the feature. Components receive state and callbacks. They never submit a request on mount.

| Shared component | Behavior to implement and test |
| --- | --- |
| `ui/Button` | For an action awaiting a response, keep the button width stable, show a busy ring and a verb such as “Saving…”, and expose `aria-busy`. Guard the submit handler as well as the control so rapid clicks and Enter send one request. Restore the action after failure. Ordinary navigation needs no busy indicator. |
| `forms/FormField` and `ValidationMessage` | Associate the label, hint and inline error with the input. Use `aria-invalid` and `aria-describedby`. Validate touched fields on blur, recheck on correction and validate all fields on submit. Keep the draft and focus the first invalid control after a failed submit. |
| `feedback/Toast` | Mount one provider in the shared shell. Stack action results at the bottom right without covering mobile controls. Announce each once without stealing focus. Dismiss success after six seconds. Pause the timer on hover or focus. Errors stay until dismissed and include a safe reason, recovery action and request ID when available. Provide a keyboard-accessible close control. |
| `ui/ConfirmDialog` | Name the action and target. Reserve danger styling for final confirmation. Keep focus inside while open and restore it on close. Cancel and Escape before submission leave data unchanged. Reuse the pending button for confirmation. |
| `feedback/Alert` | Keep page-wide conditions and form-level problems visible near the affected content. Provide recovery instructions. |
| `feedback/Skeleton` | Reserve the final layout during loading. Hide decorative shapes from assistive technology and announce loading once for the region. |
| `feedback/EmptyState` | Distinguish an empty collection from a filter with no matches. Offer the permitted first action or clear filters respectively. |
| `feedback/ErrorState` | Explain failed reads, include a request ID when available and expose a safe retry. Never repeat a mutation automatically. |
| `ui/StatusBadge` | Pair a status word with an icon or dot. Preserve meaning without color or motion. |

### Choosing the feedback

- For correctable input, map every OpenAPI `violations[].field` JSON Pointer to the matching field, including nested and repeated inputs. Show all messages together. Put unmapped or fieldless problems in a form alert. Clear obsolete errors on correction and ignore late validation results. Keep credentials and raw payloads out of feedback.
- Give each outcome one announcement. An inline validation error needs no duplicate toast. Use the shared toast for success, failure, warning and informational action results, a persistent notice for an ongoing condition and the page error state for a failed read.
- For an asynchronous operation, distinguish “started” from “finished”. Once the request is accepted, show operation progress, keep duplicate actions unavailable as appropriate and announce the terminal result once per operation. A timeout leaves the outcome unknown. Check status before offering another submission.
- Clear scoped feedback when the account or project changes. Ignore late results from the previous scope. Never carry a previous user's toast or form errors into a new session.

### Foundation and screen tests

N02-04 owns the shared controls and field errors. N02-05 applies theme and motion tokens. N02-06 mounts the provider once and integrates the shared states into the shell. N02-07 proves the components work together before screen tasks begin. T01-01 checks accessibility. The T7–T10, T14 and T15 tasks compose these components in context.

Exercise duplicate click and Enter, failed submission and recovery, simultaneous field errors, unmapped violations, keyboard focus, timed and persistent toasts, stale results and scope changes. Use controlled time for expiration tests. Run the exported shell in both themes at phone and desktop widths with reduced motion. Each screen tests the relevant states with typed fixtures. Live integration tasks verify the same outcomes through the real API.

## Data access

1. The route renders the current state. A feature hook owns the request lifetime, pagination, refresh and cancellation. On identity or project change, discard the previous result and page tokens, abort requests and close streams. Ignore late completions.
2. Use the [dashboard client](../../web/data/client.ts) for same-origin requests. Generate bindings from OpenAPI. Validate responses before rendering. Keep credentials and session tokens out of URLs, persistent browser storage, logs and error messages. Send CSRF and concurrency headers where the operation requires them. Never retry a write automatically.
3. Axum must authenticate each request and derive the account from its session. Enforce permissions again on the server. Pass the authenticated account to the [store](../../crates/nephos-store/src/store.rs). Read membership and data in one short snapshot. Start a fresh snapshot for each request. Send mutations through the versioned Strata proposal path described in [the architecture](architecture.tex#L724). Never write through a read snapshot.

Open the existing replica with `SqliteStore::open(path)`. Take one `Store::snapshot()` per request. Use `projects_for(account_id)` for memberships or `project_summary(account_id, project_id)` for Orb, volume and VPC counts and the latest activity timestamp. An inaccessible or missing project returns `None`. Drop the snapshot before external I/O. Add feature queries under [the SQLite adapter](../../crates/nephos-store/src/sqlite/mod.rs) and test them against the checked-in schema.

The first slice covers login and project-list client calls and local SQLite project reads. Serving authenticated operations, applying writes and completing the G3 creation and navigation flows remain separate tasks. Use synthetic API responses for browser checks until those routes exist.

## Acceptance checks

- At 320, 390, 768, 1024 and 1440 CSS pixels, verify long names and descriptions, keyboard access, readable role labels and no document overflow. Repeat with zoom, both themes and reduced motion.
- Test loading, empty results, malformed responses, filtering, page changes, expired sessions and recovery. A failed refresh must clear stale project data.
- Verify a membership removal during a snapshot leaves that read consistent and excludes the project on the next read. Test live session revocation again when the HTTP handlers are connected.
