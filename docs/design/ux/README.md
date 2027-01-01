<!-- Entry point for dashboard implementers and reviewers in a standalone checkout. -->

# Build a Nephos screen

[Screen and operation inventory](inventory.md) · [20 rules and findings](review.md) · [Flow transitions](../flows/README.md) · [Visual acceptance](../ui-review.md)

## Visual hierarchy and proximity

- Lead with the affected resource and its state. In an operation drawer, highlight the current or failed step and place the explanation beside the steps. Keep the request ID available for support.
- Give one action visual priority within the task. In the operation footer, place Close 8 px before View operation and give View operation the filled style. Keep unrelated forms and their submit buttons in separate groups.
- Place a field hint close to its control, typically 10 px below it. Put section dividers outside the group. For destructive selections, show the impact first, keep all options together and explain what happens to excluded items before confirmation.
- Pair status colors with words. Check dense rows, disabled controls, dialogs and both dashboard themes at actual size. Check narrow layouts and keyboard focus in the running console.

## Recovery and visible state

- [G22](../screens/account/README.md#g22) keeps the project draft editable. Put the name conflict beside the field and preserve the description. Return focus to the name. Only an explicit submission may create the project.
- [G28](../screens/account/README.md#g28) clears the state filter in place. Keep the project scope. [A71](../screens/admin/README.md#a71) shows destination usage and free space together. Manage destinations returns to the destination list without starting a backup.
- In a blocked drawer, name the reason and offer the nearest permitted view or editor. Preserve the draft when returning to edit. Keep Close available for dismissal. Recheck permissions and current state before any write.
- In a table, show inactive filters as selectors. Reserve removable chips and Clear filters for applied criteria. Match the sorting arrow to the actual order. Show the result count beside the list title.
- In the dashboard, use a solid line for vCPU and a dashed line for RAM in both the plot and legend. Show uncapped consumption as a value without a percentage bar.
- Operation summary shows observed steps. View operation opens the full record, including who started it and when. After an interrupted move, show Unknown until a fresh read establishes the Orb’s state.

## Showing relationships and quantities

[Browse the 39 revised screens and their design rationale](visual-decisions.md)

Keep exact values, units and consequences in text. Use the same scoped data for the visual and its accessible description. Hide decorative connectors from screen readers. Stack related items in reading order on narrow screens. Preserve focus, action labels and destructive warnings.

- [Disk usage](../screens/compute/README.md#c21) pairs percentage used with absolute space left. A missing reading means unknown. [Growth](../screens/storage/README.md#s5) shows the capacity added by the draft.
- [Subnet conflict](../screens/network/README.md#n15) uses a shared IPv4 scale. Partial results cannot establish availability. [Network attachments](../screens/compute/README.md#c22) describe membership. Firewall and routing policy determine reachability.
- [Alert duration](../screens/operations/README.md#o23) counts a continuous breach. Suppress the duration when samples or evaluation rules are missing. Never interpolate across a gap.
- [Restore impact](../screens/storage/README.md#s21) maps the source to each affected disk before confirmation. Repeat the mapping for multiple disks. Block replacement until every target is known.
- [Lease timing](../screens/admin/README.md#a48) compares the lease plus drift to the timeout in the same units. Keep each value visible and enforce the strict inequality even when rounded labels appear equal.

## Start from a screen ID

Look up the ID in the [inventory](inventory.md). Use the image for layout, the flow for the trigger and return path, and [OpenAPI](../../../api/nephos-api.yaml) for allowed inputs, roles and results. A screen can show a command owned by a different screen or client. Trace the controls as well as the listed operations.

| If the task names | Read first | Implementation boundary |
| --- | --- | --- |
| G3 Projects | [Projects feature](../../../web/app/projects/use-projects.ts) | In the read-only directory, `getSession` establishes the current account. `listProjects` supplies rows, total and next cursor. Use each row’s `created_by` for creator identity and `my_role` for membership. A missing creator stays unavailable. |
| C3 bulk actions | [All six actions](../flows/transitions.md#orb-bulk-actions) | Expose six callbacks or one typed action with six choices. Pass selected UUIDs to the owner. Other screens own the confirmations, requests and results. |
| S9 Turn on backups | [Backup controls](../dashboard.md#backup-controls) | Show the current root and attached data disks as a read-only list. Read coverage again when the policy reopens. Preview the next dated recurring run in UTC and keep the immediate run an independent, unchecked choice. |
| S10, S21, S33, S34 | [Restore modes and disk impact](../flows/transitions.md#restore-from-a-backup) | Read the backup and current Orb before Replace. Test both modes against the same progress and failure components. |
| Progress, failure or completion | [Accepted writes](../flows/transitions.md#accepted-writes) | Use the returned operation ID. Show the failed request ID separately when available. Reopening a job performs a read. |
| M2.1–M2.50 | [MVP 2 transitions](../flows/transitions.md#mvp-2-transitions) and [sources and roles](../flows/transitions.md#mvp-2-data-and-permissions) | Resolve affected routes, hostnames, VPCs or workloads from current scoped reads. Keep menu clicks separate from writes. |
| M2.48 Peer a VPC | [Peering picker](examples/M2.48-vpc-peering.png) | Include project, VPC name and range in the visible radio label and accessible name. Start without a selection. Show both endpoint identities and the immediate bidirectional routes next to Peer. Submit the selected candidate's VPC UUID. |
| M3.1–M3.26 | [Token and IAM ownership](../flows/transitions.md#personal-tokens-and-iam-accounts) and [CLI authorization](../flows/transitions.md#cli-authorization-and-status) | Distinguish signed-in user, project owner and terminal actions. Only the terminal polls for a device token. |
| M3.6 Create IAM account | [First-token form](examples/M3.6-create-iam-account.png) | The example shows an opted-in draft. Start with issuance unchecked. Upon opt-in require a token name, show the project scope and let the user enter an expiry in days or leave it blank for no expiry. If the reply is lost, use the IAM account's token list to identify and revoke the issued credential. |

For each control, identify the displayed field and its data owner, the action that enables it, the allowed role, the callback or request and the success, failure and cancel destinations. If a field has no authorized source, describe the gap in the task evidence and use the feature’s unavailable state. Never infer an endpoint from a button label.

## Orb access

[C6 Network and access](../screens/compute/README.md#c6) requires at least one SSH method. Start with no method selected. Let users clear the last key and use a password alone. Keep Create disabled until the selection is valid and explain the missing input next to the controls.

| SSH selection | Can create | Sudo |
|---|---|---|
| Keys only | Yes | Passwordless |
| Password only | Yes | Requires the SSH password |
| Keys and password | Yes | Passwordless for both login methods on the shared account |
| Neither | No | Choose a key, a password or both |

Under **Key**, offer **Saved keys**, **Generate a key** and **Paste a key**. A selected key source alone does not count without a saved key, a valid pasted public key or a request to generate one. Show a generated private key once in C10. Under **Password**, require at least eight characters when supplied. Mask it and show only Set or Not set in summaries. Never persist passwords in drafts. The two selected keys in C6 illustrate one example.

[C19 Console](../screens/compute/README.md#c19) signs authorized writers in automatically on managed images, independent of SSH settings. [C20 Custom image](../screens/compute/README.md#c20) shows the guest-controlled prompt. Do not collect a console password during creation. Viewers can only watch. End the prior shell before handing write access to another user.

## Before editing

1. Find the ID in the inventory and open its image, [category transcript](../../README.md#dashboard), entry action and adjacent states. Identify the base view, selected resource, overlay or tab, exit and recovery path. A drawer is a state of its owning feature. Preserve the underlying list and scroll position.
2. Match the operation to [OpenAPI](../../../api/nephos-api.yaml). Check schema, permissions, status transitions, pagination, conflicts and headers. Use [handoff](../handoff.md) for integration and [dashboard behavior](../dashboard.md) for interactions. Follow the current task's milestone. An operation listed beside a screen does not authorize calling it on mount.
3. Search the checkout before adding code. Include existing components, hooks, CSS variables, assets and tests. Identify the component and feature owner for each part of the screen. Check the actual exports in this revision. A design name in the roadmap does not establish that the implementation exists.

| Need | Start here | Reuse decision |
| --- | --- | --- |
| Layout, colors, type, motion | [F1–F7](../screens/foundations/README.md), [D1–D10](../screens/dark/README.md), [shared CSS](../../../web/app/dashboard.css), [layout](../../../web/app/layout.jsx) | Use theme variables and the shared shell. Extend a missing token centrally. Keep feature CSS scoped to composition. |
| Icons and wordmarks | [I1–I3](../screens/icons/README.md), [service SVGs](../../../brand/services/), [brand](../../../brand/README.md) | Use one service asset per service, shared glyphs for actions. Do not crop screenshots or redraw logos. |
| Controls, forms, feedback | [N02 plan](../../mvp1/v0.1.0/N02.md), [component contracts](../dashboard.md#shared-controls-and-feedback), [T states](../screens/shared/README.md) | Look under `web/components/{ui,forms,feedback}`. N02 owns the shared shadcn/ui foundation. Reuse its variants and single toast provider. |
| Project identity and lists | [ProjectName, ProjectSwitcher, identity](../../../web/app/projects/project-switcher.tsx), [G3](../../../web/app/projects/page.tsx), [F4](../screens/foundations/README.md#f4) | Compose the existing identity helpers. Extract genuinely shared list behavior once. Do not clone G3's page-local filter into a global search. |
| Requests and state | [client](../../../web/data/client.ts), [generated types](../../../web/data/contract.ts), [useProjects](../../../web/app/projects/use-projects.ts), [tests](../../../web/tests/e2e/projects.spec.mjs) | Keep data access in the feature. Extend the binding generator for missing contract support in its owning task. Avoid parallel fetch wrappers, handwritten copies of API types and per-row session reads. |
| Feature rules | [Naming](../naming/README.md), [CPU](../cpu/README.md), [backups](../dashboard.md#backup-controls), [node tabs](../flows/README.md#flow-7) | Resolve the actual default and unit from policy, capability and contract. Keep resource identity by UUID. |

G3 is a read-only slice. Reuse [Button](../../../web/components/ui/button.tsx), [StatusBadge](../../../web/components/ui/status-badge.tsx), [Skeleton, EmptyState and ErrorState](../../../web/components/feedback/read-state.tsx) and [ToastProvider and useToasts](../../../web/components/feedback/toast.tsx). The root layout already mounts the provider. Extend these implementations in place when completing N02. Check for the form field and confirmation primitives before consuming them. If the task owns a missing shared pattern, implement and test it once at the shared boundary. Otherwise identify the prerequisite, explain which export or behavior is missing and continue independent work. Avoid local fallback kits, copied shadcn sources, alternate providers and new UI dependencies for a single screen.

## Separate examples from behavior

- Keep labels and explanatory copy in the UI. Supply names, identifiers, roles, counts, times, limits, prices, metrics, addresses, action availability and lifecycle states through typed inputs. Never import a design transcript, preview, fixture or screenshot as production UI. Empty and unavailable are real states.
- A screen-only task renders typed props and emits callbacks. Mount it with synthetic responses in tests. A connected task obtains validated responses from the same-origin client in the static export served by axum. Missing endpoints stay explicit. Never silently switch to demo data.
- G3 must distinguish two equal project names with different creators and permissions. Change the account, project UUIDs, timestamps and page size in the second test. Verify the selected ID, labels, totals and permitted actions all change correctly.
- C5 and D8 illustrate the same feature. Follow the [create rules](../naming/README.md#create) for a stable editable suggestion. Omit an untouched or cleared name. Render the returned name even if the server resolves a collision. Never seed examples like `dev-2`, the preview clock or a fabricated random suffix.
- C29 opens with a blank confirmation field and unchecked deletion choices. Keep the final action disabled until the typed name matches. Derive each disk's fate from its actual deletion policy and the user's retention choices. Submit the retained IDs via `keep_volume_ids`. Never offer to delete a volume whose policy prevents deletion with its workload. See [the deletion flow](../flows/transitions.md#delete-an-orb).

## Reading the inventory

Each row has a manually assigned primary [review case](review.md#interaction-cases). Apply additional cases for embedded interactions. Flow numbers are local to each MVP and come from literal IDs on connected endpoints. Each remaining row links to its [owning flow or shared reference](../flows/transitions.md#flow-inheritance). The [tab contracts](../flows/transitions.md#shared-tab-views) describe the underlying views, scope and return behavior. Operation IDs come from OpenAPI `x-ui` and may span multiple actions. A dash means no direct match. Check the owning flow and contract before deciding a state is local.

API checks apply when invoking the relevant operation. **202** requires background tracking and terminal feedback (rules 2–6, 14–15). **412** requires conflict recovery with preserved input (7, 12). **DELETE** requires impact review and explicit confirmation (9, 11). Check other disruptive actions too, including POST operations such as restart. A screen can expose multiple operations with different response codes.

Text cues are rule numbers from a keyword scan of source cells, including covered layers. A percentage may be a CPU reading. A word like “started” cannot prove a toast appeared. Use cues to locate evidence only. Flags show unusual PNG dimensions, text boxes outside the frame, unexpected font declarations and candidate contrast ratios with source x,y coordinates. See [audit limits](review.md#coverage). No flags means only that the scan found none.

## Evidence to leave with a change

Record screen and flow IDs, operation IDs or local callbacks, reused module paths, new shared behavior and its owner. Include tests with two distinct data sets, missing values, denial, delay, failure, retry and scope change as applicable. Verify keyboard and assistive output, both themes, reduced motion, zoom and widths 320, 390, 768, 1024 and 1440. Attach redacted before/after evidence and list untested conditions. Follow [web checks](../../../web/README.md) and [visual review](../ui-review.md). Keep live acceptance separate from fixture evidence.
