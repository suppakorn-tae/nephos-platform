<!-- Starting scope, contract checks and unresolved decisions for implementation agents. -->

# Nephos and Strata implementation handoff

For mockups and dashboard work, follow the [visual review checklist](../../nephos-platform/docs/design/ui-review.md) and attach the rendered font and layout evidence.

[Mixed disks, backup destinations and offline recovery](backup-recovery.md) · A4, A21, S9, SD01, SD05 and SD08.

[Resource names, hostname stability and rename acceptance](../../nephos-platform/docs/design/naming/README.md)

Start with MVP 1 and its [audit and acceptance tests](mvp1/audit.md). Use the [repository plan](repository-plan.md) and [coding standard](../../CODING_STANDARD.md). This workspace contains designs. Use the selective reuse rules below. Record the Strata release pin in Nephos when integrating the two.

## First vertical slice

Use local sign-in through project listing (G1–G3) to test the dashboard, Rust API and persistence together. This is a suggested starting point.

1. Read the [UI conventions](../ux-ui/README.md), [OpenAPI contract](../api/nephos-api.yaml) and [schema](../database/schema.sql). Use operation IDs and x-ui to locate related screens. Check x-mvp, role, security and individual responses before implementing a handler. Edit the [generator](../api/src/gen_openapi.py) for contract changes.
2. Render G1 from getAuthConfig. Submit login once per attempt. Both an unknown username and an incorrect password must display the same G2 message on 401. Test 429 and 503 separately. Keep entered credentials out of logs.
3. On success, load the authenticated project list. Verify session restoration on reload, session expiry, empty results and logout. Test access with two users whose project memberships differ.
4. Exercise the static export through axum, including a direct reload. Compare light and dark renders with the guide and test keyboard navigation. Run the SQLite checks with `python3 schema_check.py` from `design/database`. Include API integration tests against a real test store before declaring the slice complete.

## Code selection and repository setup

Start Strata independently. Use the existing Nephos PVE checkout at `../nephos/nephos` revision `0a25f48bcd9db6c754a2fa1b200f77115df1260d` as reference material for Nephos. Keep its working tree, local settings, deployment files and data untouched. D-117 governs reuse.

| Candidate | Decision and required evidence |
| --- | --- |
| `web/src/lib/theme.ts` | Evaluate the small preference parser and its tests. Verify missing and malformed settings, system changes, first paint and F1 tokens with shadcn/ui. |
| `web/src/lib/net/cidr.ts`, `web/src/lib/format/` | Evaluate pure helpers separately. Test address boundaries, non-/24 pools, binary units and browser versus account time zones. Keep validation authoritative in Rust. |
| `web/next.config.ts` and legacy routes | Replace standalone server output and runtime redirects with static export and the axum routing rules below. |
| `nephos-ipam`, store, migrations | Preserve useful test scenarios such as concurrent allocation, retries and repeated release. Implement against SQLite and Raft. Exclude PgPool, independent commits, PVE VMIDs and fixed subnet assumptions. |
| PVE providers, old agent protocol and generated clients | Exclude from the new build. Generate clients from the current contracts. Review reconciliation and operation logic separately for ordering, restart and replay. |

For each proposed import, record source revision and path, license and notices, intended behavior, dependencies, failure cases, test results and reason to keep it. Reject code with unclear ownership, hidden global state, obsolete policy, unbounded retries or an unnecessary dependency. A simpler implementation against the new contract is preferred when adaptation costs more. No module has blanket approval.

Create separate Rust workspaces with toolchain files and committed lockfiles. Nephos owns the static Next.js TypeScript dashboard, Tailwind, shadcn/ui component sources, pnpm version and lockfile. Resolve and pin compatible versions in the target builds. Strata owns the proto files and descriptor release. Bootstrap both using the design snapshot, then pin the first tested Strata tag and descriptor digest before release. Never invent a release tag. Use the [UI guide](../ux-ui/README.md) for component ownership.

## Browser routes

Use Next.js static export with trailing slashes and unoptimized images. Each path below has a built index.html. Braces denote a finite list of pages, expanded at build time. Resource IDs are query parameters read by client components under Suspense.

| Path | Scope |
| --- | --- |
| `/sign-in/`, `/projects/`, `/account/{profile,ssh-keys}/` | G1–G5, account and key management |
| `/project/{overview,operations,members,quotas,settings}/` | G6, G17, G23–G26, G28 and project administration |
| `/project/{orbs,images,devices,volumes,snapshots,backups}/` | Compute and storage |
| `/project/{vpcs,security-groups,public-ips,virtual-ips,dns}/` | Networking |
| `/project/{metrics,dashboards,alerts,activity}/` | Observability and audit |
| `/admin/{overview,nodes,pools,settings,users,projects,sizes,images,recipes,devices,network,backups,audit}/` | Cluster administration |
| `/admin/{tailscale,cloudflare}/`, `/project/{sparks,cubes,peering}/` | MVP 2 |
| `/account/tokens/`, `/admin/iam/`, `/cli/`, `/device/` | MVP 3 |

Axum serves public sign-in and static assets, checks sessions on protected pages and routes the root to projects or sign-in. Keep API, streams and socket routes separate. After authentication restore only a validated local dashboard destination. Preserve query parameters on reload. Use `?project=<uuid>&id=<uuid>&tab=activity` for a project resource, omitting id and tab on lists. Use `view=create` for creation. Keep dialogs, secrets and draft data out of URLs. Opening a confirmation or reloading a page must never execute a mutation. Reset resource selection, cached responses and streams on project change. Test direct loads, back/forward, expired sessions, invalid IDs, cross-project access and disabled MVP routes. Render T11 or T12 according to the API response.

## CPU input and display

Label CPU amounts in vCPUs. Orbs take positive whole vCPUs. Filter out fractional catalog sizes for Orbs and check the resolved size again on create, retry and resize. Spark and Cube inputs allow up to three decimal places in steps of 0.001 vCPU. Reject excess precision without rounding. Parse the decimal text exactly, padding fractional digits to three places. Send integer `millivcpu` and show 2000 as 2, 250 as 0.25 and 1 as 0.001. Apply the same conversion to quotas, usage and placement. Keep physical threads, utilization and overcommit ratios in their own units.

### Host CPU protection

In A10 (Placement), expose the per-node host reserve in vCPUs (default 0.5, zero allowed) and cluster defaults for CPU (1.5×) and disk (2×). Use `v_node_commitment.millivcpu_limit` for node fit and sum per-node limits for cluster totals. Recheck at commit. Preserve workloads when limits decrease. Show control, system and workload CPU weights as integers from 1 through 10000, defaulting to 300, 200 and 100. Send all three weights in each node configuration. A weight sets relative priority under contention. It cannot guarantee a minimum CPU allocation.

A40 saves the node CPU ratio separately from Strata membership preferences. A46 sets the disk ratio per storage pool. Show the effective value and distinguish inheritance from an explicit value equal to the default. Accept ratios ≥ 1, omit unchanged fields and send null to inherit. Refresh the ETag after each save.

Use v_pool_commitment for disk admission. Assign each new disk to one eligible pool, group increases by pool and recheck inside the write transaction. A blocked pool has zero headroom. Two pools with 1 and 3 GiB free cannot fit a 4 GiB volume. Node and cluster disk totals are for reporting only. Preserve overrides when refreshing Strata inventory.

## Lifecycle rules and regression cases

- **Device reservation (D-116).** C12 and C51 expose Detach device for a member with a confirmed stopped Orb and a reservation. Show device and Orb names, explain that restart loses access, and require confirmation. PATCH the Orb with `{"device":null}` and its ETag. Omitted device preserves the reservation. Serialize against start, move and deletion. Reject running, unknown or busy with 409, stale ETag with 412. Refresh Orb and device after success. Keep the project assignment. Test competing claims, stop/start retaining the same PCI address, blocked reassignment and move, explicit detach and completed deletion. Never free hardware on a timeout.
- **VPC recovery (D-116).** Nephos derives state from the same committed snapshot as reservations and workloads. After add, removal or replay, compare the full VPC CIDR with every reservation, including nested ranges. One remaining overlap keeps conflict. With none, return active when workloads remain and record_only otherwise. Running workloads stay up. Refresh A65, A66 and N1. Test two overlapping reservations removed in either order, adjacent ranges, empty VPC and leader restart. Strata removes per-node configuration after the last local workload leaves. Retry until observed state confirms removal, including after node recovery.
- **Workloads and storage.** Track generation across pending, creating and running or failed. Ignore stale reports. Loss of contact yields unknown. Replay a failed create without duplicate allocation. Test data volume detach and same-node reattach, wrong-node refusal, root protection and D-74 deletion defaults.
- **Network and identity.** Verify unheld and allowed VIP takeover, automatic DNS cleanup without deleting manual records, account deletion revoking tokens and optional expiry. Removing project membership must immediately remove access to that project. Store UTC and render the browser zone for a null preference.

## Delivery order and acceptance

| Stage | Depends on | Required demonstration |
| --- | --- | --- |
| 0. Contracts and builds | Design snapshot | Reproduce generated files, compile RPCs, run SQLite checks, build static shell and both binaries from clean locked installs. |
| 1. Strata foundation | 0 | Bootstrap standalone, join and restart a node, recover Raft state, reject unsafe lease timing and prevent competing leaders from serving writes. |
| 2. Nephos activation and identity | 1 for integration | Reject nonempty activation, resume interrupted activation once, run G1–G3, test OIDC, keys, membership, quotas and read-only behavior. |
| 3. Infrastructure | 2 | Enroll nodes, select storage, verify image before enable, reject bad digest, configure network and test allocations and D-116 recovery. |
| 4. Orb lifecycle | 3 | Run C1–C53 with storage and network dependencies. Verify console, rollback, restore, move interruption, device reservation and deletion outcomes. |
| 5. MVP 1 release | 4 | Complete all MVP 1 rows including alerts, metrics, audit, administration and recovery. Exercise failover, replay, upgrades and resource measurements on a representative cluster. |
| 6. MVP 2 | 5 | Test peering overlap rejection. Deliver Tailscale, Cloudflare Tunnel, Sparks then Cubes in D-112 order. Test disconnect, failed launch and cleanup. |
| 7. MVP 3 | 6 | Test IAM scope, token reveal once, expiry, revocation, CLI approval, denial, timeout and operation tracking. |

For each stage use the [screen index](../api/src/hifi-screens.tsv) and [API coverage table](../api/tex/coverage.tex) as the test inventory. Each screen needs an entry action, expected visible state, allowed next action and failure or exit case. For UI-only rows verify local behavior. For each operation test its declared success payload, applicable role boundaries, invalid input and documented error codes. Check persisted effects and absence of side effects on rejection. For asynchronous writes follow the operation to terminal state, reconnect after interruption and verify replay does not duplicate effects. Tie evidence to screen and operation IDs in CI. Keep parked features out of scope.

## Verification

Run `python3 design/check_design.py` from the design workspace with Python 3, PyYAML, protobuf and either protoc on PATH, a PROTOC executable path or grpcio-tools. It compiles Strata, regenerates contracts and tables in temporary storage, checks references and runs the SQLite suite. Run it on contract changes. The application repositories must additionally run formatting, lint, locked builds, unit and integration tests, generated-client compatibility and dashboard type, accessibility and browser checks. The design checks alone cannot certify runtime behavior.
