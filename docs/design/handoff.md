# MVP 1 implementation rules

For UI changes, follow the [visual review checklist](ui-review.md). Check the listed corrections before using the initial backup screens as references.

[Backup destinations and policies](backup-recovery.md) · A21, N08 and D05.

[Resource naming flows and acceptance checks](naming/README.md) · [Interactive preview](naming/index.html)

See [architecture](architecture.pdf) and [CI](../CI.md). The application contracts are authoritative. The Nephos CLI is deferred.

## Service address acceptance

Run shared and segmented activation on separate empty clusters. Record the leader, term and observed addresses on both VLANs. Keep tenant virtual IP tests separate.

- **Shared default.** Omit both flags. Check that enrollment and Nephos use the management VIP. Upgrade an existing cluster and verify that it stays shared.
- **Segmented.** Configure the dedicated CIDR and tag together. Reject partial input, missing voter paths, conflicting IPs and unsupported members. Retry an interrupted activation with the original settings. A changed request under the same ID must fail.
- **Access.** A4 names the management VIP. In A9 and A48, compare shared, dedicated and unavailable values. Neither address is editable. A lease change sends neither endpoint.
- **Failover.** Observe both networks during transfer, isolation, reboot and recovery. Allow a gap. Each address has at most one holder and both must belong to the same leader. Verify no stale writes. Drop only the Nephos VLAN and check management access remains available without dashboard fallback.
- **Stand-ins.** A management-only worker can run workloads. Skip it for promotion. With no eligible replacement, keep the voter set and report degraded redundancy. Recheck network paths before restoring a preferred voter.


## Personal sign-in methods (D-30)

G14 shows the methods returned by `getMe`. The account kind records how the person first signed up. Keep the same account ID, projects, roles and keys through every change. IAM accounts cannot use these controls.

- For a password login, **Link SSO** verifies the password through `linkMySso` and redirects to the configured provider. A conflicting binding fails without moving either identity. Never link by email.
- For SSO without a password, **Set local password** starts `authorizeMyPassword`. Require fresh authentication of the same issuer and subject. After returning to G14, confirm the new password twice and submit `changeMyPassword`. Use the current local password for subsequent changes.
- For both methods, **Unlink SSO** requires the current password through `unlinkMySso`. Keep the password. Cancelled, expired or replayed callbacks leave both methods unchanged.
- Bind each flow to its purpose, account, browser session and original credential. Check CSRF on all profile writes. Recheck enabled status, binding, policy and quorum at commit. Never put passwords or setup proofs in URLs, logs or audit events.
- A12 can require SSO for a linked user. Block local login, password changes, admin resets and unlinking while enforced. A13 must reject provider changes that would strand users. Keep a local administrator available. Show the policy in G14.

## Strata workload mapping

Nephos owns product names. Translate them at the Strata client boundary in both directions, including nested workload specs in moves and restores. Keep the public Nephos API and Nephos database vocabulary unchanged.

| Nephos kind | Strata WorkloadKind | WorkloadSpec runtime | Strata node kind |
| --- | --- | --- | --- |
| orb | WORKLOAD_KIND_VM | vm (VmRuntime) | vm |
| spark | WORKLOAD_KIND_MICROVM | microvm (MicrovmRuntime) | microvm |
| cube | WORKLOAD_KIND_CONTAINER | container (ContainerRuntime) | container |

Reject mismatched kind and runtime pairs on writes. An unknown observed kind must never default to a VM. Only VMs are in MVP 1.

## Browser routes

Apply the [dashboard layout, motion and data access rules](dashboard.md) to every route.

Use Next.js static export with trailing slashes and unoptimized images. Each path below has a built index.html. Braces denote a finite list of pages, expanded at build time. Resource IDs are query parameters read by client components under Suspense.

| Path | Scope |
| --- | --- |
| `/sign-in/`, `/projects/`, `/account/{profile,ssh-keys}/` | G1–G5, account and key management |
| `/project/{overview,operations,members,quotas,settings}/` | G6, G17, G23–G26, G28 and project administration |
| `/project/{orbs,images,devices,volumes,snapshots,backups}/` | Compute and storage |
| `/project/{vpcs,security-groups,public-ips,virtual-ips,dns}/` | Networking |
| `/project/{metrics,dashboards,alerts,activity}/` | Observability and audit |
| `/admin/{overview,nodes,pools,settings,placement,sign-in,users,projects,quota-defaults,sizes,images,recipes,devices,network,backups,audit}/` | Cluster administration |
| `/admin/{tailscale,cloudflare}/`, `/project/{sparks,cubes,peering}/` | MVP 2 |
| `/account/tokens/`, `/admin/iam/`, `/cli/`, `/device/` | MVP 3 |

Axum serves public sign-in and static assets, checks sessions on protected pages and routes the root to projects or sign-in. Keep API, streams and socket routes separate. After authentication restore only a validated local dashboard destination. Preserve query parameters on reload. Use `?project=<uuid>&id=<uuid>&tab=activity` for a project resource, omitting id and tab on lists. Use `view=create` for creation. Keep dialogs, secrets and draft data out of URLs. Opening a confirmation or reloading a page must never execute a mutation. Reset resource selection, cached responses and streams on project change. Test direct loads, back/forward, expired sessions, invalid IDs, cross-project access and disabled MVP routes. Render T11 or T12 according to the API response.

## CPU input and display

See the [CPU sizing examples](cpu/README.md). Label CPU amounts in vCPUs. Orbs take positive whole vCPUs. Filter out fractional catalog sizes for Orbs and check the resolved size again on create, retry and resize. Spark and Cube inputs allow up to three decimal places in steps of 0.001 vCPU. Reject excess precision without rounding. Parse the decimal text exactly, padding fractional digits to three places. Send integer `millivcpu` and show 2000 as 2, 250 as 0.25 and 1 as 0.001. Apply the same conversion to quotas, usage and placement. Keep physical threads, utilization and overcommit ratios in their own units.

### Host CPU protection

In A10 (Placement), expose the per-node host reserve in vCPUs (default 0.5, zero allowed) and cluster defaults for CPU (1.5×) and disk (2×). Use `v_node_commitment.millivcpu_limit` for node fit and sum per-node limits for cluster totals. Recheck at commit. Preserve workloads when limits decrease. Show control, system and workload CPU weights as integers from 1 through 10000, defaulting to 300, 200 and 100. Send all three weights in each node configuration. A weight sets relative priority under contention. It cannot guarantee a minimum CPU allocation.

A40 saves the node CPU ratio separately from Strata membership preferences. A46 sets the disk ratio per storage pool. Show the effective value and distinguish inheritance from an explicit value equal to the default. Accept ratios ≥ 1, omit unchanged fields and send null to inherit. Refresh the ETag after each save.

Use v_pool_commitment for disk admission. Assign each new disk to one eligible pool, group increases by pool and recheck inside the write transaction. A blocked pool has zero headroom. Two pools with 1 and 3 GiB free cannot fit a 4 GiB volume. Node and cluster disk totals are for reporting only. Preserve overrides when refreshing Strata inventory.

## Lifecycle rules and regression cases

- **Device reservation (D-116).** C12 and C51 expose Detach device for a member with a confirmed stopped Orb and a reservation. Show device and Orb names, explain that restart loses access, and require confirmation. PATCH the Orb with `{"device":null}` and its ETag. Omitted device preserves the reservation. Serialize against start, move and deletion. Reject running, unknown or busy with 409, stale ETag with 412. Refresh Orb and device after success. Keep the project assignment. Test competing claims, stop/start retaining the same PCI address, blocked reassignment and move, explicit detach and completed deletion. Never free hardware on a timeout.
- **VPC recovery (D-116).** Nephos derives state from the same committed snapshot as reservations and workloads. After add, removal or replay, compare the full VPC CIDR with every reservation, including nested ranges. One remaining overlap keeps conflict. With none, return active when workloads remain and record_only otherwise. Running workloads stay up. Refresh A65, A66 and N1. Test two overlapping reservations removed in either order, adjacent ranges, empty VPC and leader restart. Strata removes per-node configuration after the last local workload leaves. Retry until observed state confirms removal, including after node recovery.
- **Workloads and storage.** Track generation across pending, creating and running or failed. Ignore stale reports. Loss of contact yields unknown. Replay a failed create without duplicate allocation. Test data volume detach and same-node reattach, wrong-node refusal, root protection and D-74 deletion defaults.
- **Network and identity.** Verify unheld and allowed VIP takeover, automatic DNS cleanup without deleting manual records, account deletion revoking tokens and optional expiry. Removing project membership must immediately remove access to that project. Store UTC and render the browser zone for a null preference.

## Acceptance tests

| Area | Expected behavior |
| --- | --- |
| Sign-in and quorum | Local failure gives a uniform 401. OIDC callback creates a session and requires quorum despite using GET. Without quorum return 503 before issuing session cookies. Existing authorized reads, metrics queries, policy preview and operation waits remain available on a reachable API. |
| Console C11, C19–20 | Permit a viewer to watch. Enforce read-only for viewers and pending or creating Orbs even if the client asks for input. Block keyboard, resize, break and reset from watchers. Test a second writer and membership removal during a connection. |
| Operations G23–26 | Resolve authorization from the job on every read, wait and cancel. Require current project access or admin for cluster jobs. Never treat a deleted project's null ID as public. Recheck after waiting. A timeout returns current state. Use wait as a fallback after stream loss. |
| Cancellation | Serialize the initial claim and cancel against the same committed version. Cancel only queued jobs with zero attempts. The losing claim sends no order. A late cancellation returns 409. Undo provisional reservations and pending desired changes in the cancellation commit, without reverting subsequent edits. Verify reconciliation cannot recreate cancelled work. |
| Retry C10–11 | For a keyed write, authenticate and authorize first. Match account and key against a fingerprint of method, path, effective query, conditional headers and body. Replay a matching committed result for 24 hours before re-evaluating a stale precondition. A different fingerprint gives 422. Persist the sanitized result in the same commit as the write. Dry runs neither reserve capacity nor consume keys. Unkeyed uncertain mutations require a fresh read before retry. |
| One-time values | Inject a lost response after Orb creation. Retry must identify the original operation without a second private key. Inspect store, logs, audit and events for secret leakage. Tell users the key cannot be recovered. For keyed join requests commit a 409 marker before dispatch, with only the winning request allowed to issue the RPC. Never automatically repeat it. A lost reply requires an explicit fresh request. An unused prior token may remain valid until expiry. |
| Events G11 | During reconnect, replay authorized notifications in ascending ID order, then hello, then live events. Deduplicate at the replay boundary. Refetch on resync, reject inaccessible forward marks and preserve a monotonic per-account read cursor across tabs. |
| Labels C1, C35 | Match SQLite key and value grammar for writes and filters. Null removes a key during merge patch. Check the 64-key limit after merging. Reject invalid updates without changing labels. |
| Reviewed deletion C29 | Submit the exact reviewed attachment and policy tag plus explicit keep IDs. Reject missing inputs, newly attached disks and policy changes before dispatch. Retained disks must be detached. |
| Policy S9 | Race the first enablement from two clients. Expect one accepted schedule and at most one immediate run. Disable and re-enable to confirm the old tag stays stale. Attach another disk and verify coverage at the next run. |
| Restore S10, S21 | Remove original volumes after backing up two disks. Verify a fresh restore by original role and identity. Reject duplicate mappings, changed targets, corrupted bytes or swapped files before cutover. |
| Node restart | Lose a mixed Apply reply, restart and replay. Check the original per-change outcomes and a single restart. Interrupt a queued task and reconnect after cancellation. Require one terminal result and no second execution. |
| Inventory | Every MVP 1 operation has a same-stage screen, data or RPC dependency and declared access level. All long-running calls identify the job store. Check 202 tracking, stale ETags, malformed input, competing writes and any documented dry run for each applicable operation. |

## Runtime gates

1. Exercise separate clients against a real cluster. Race the last quota slot, last address, same device and last owner. Prove only valid changes commit. Retry a stale proposal against fresh state and revalidate permissions.
2. Fail over before proposal, after commit, during dispatch and after Strata applies an order. Recover by operation ID and generation. Verify no duplicate disk, IP or VM. A disconnected node must stay unknown until fresh observation. Confirm stale leaders cannot mutate state.
3. Interrupt image download, move, backup and restore. Verify digest rejection, rollback or resumable progress, source preservation until destination confirmation, and cleanup after restart. Restore a database copy and check resource ownership and outstanding jobs.
4. Exercise every MVP 1 flow against the static export through axum, including cross-project navigation, keyboard access, theme switching, reload and stream reconnection. Record evidence against each screen and operation ID.

## Resource names and identity

Pass an authorized request, the current leader term and the local Strata
`StoreServiceClient` to `SqliteStore::create_named`. The store reads the
idempotency key and occupied names at one applied index. On a private copy,
the resource writer must check `Proposal::identity_at` against that copy's
applied index, returning `Capture::Stale` on mismatch. Revalidate access and
capture one SQLite session changeset containing both the resource and the
idempotency response. Leave `store_applied` to Strata.

The store submits `Propose` with the exact base index (including zero), term
and resource UUID as request ID. Only a stale copy or an ABORTED base check
permits a rebuild. On success, verify the term and log index, then read the
persisted response at or beyond that index. Never resubmit an ambiguous
failure automatically. The HTTP handler can recover the committed response
with the same account, idempotency key and request hash.

Keep the original UUIDv7 and resolved name on retries and Raft
replay. Use UTC minute precision, for example `orb-20260731-1950`. Prefixes
are `orb`, `spark`, `cube`, `vpc`, `subnet` and `sg`. Show an editable
suggestion in the dashboard. Omit the field for untouched suggestions and
cleared inputs so the server resolves concurrent creates. Show the final name
from the response. Explicit duplicates conflict.

Allocate the first available name (base, then -1, -2, …) in the same
serialized operation as creation. Check all workloads in a project together
and also check hostnames in the target VPC, including shared networks. VPC
names are unique per project. Subnet and security group names each have
their own scope within a VPC. For automatic networking use the constants
`default`, `default-a` and `default` respectively. Identify defaults by
their persisted role, never by comparing display names.

Copy the resolved workload name into hostname on creation. Use hostname
for guest initialization and automatic DNS. A name-only PATCH checks the
ETag and updates display metadata without changing IDs, hostname, DNS,
attachments or power state. No Strata operation is needed. For existing snapshots, follow
the [offline hostname migration](../../database/migrations/README.md).
Before applying a vNIC move or subnet reassignment, check for conflicts
against hostnames throughout the destination VPC, including shared projects.
A database conflict aborts the statement. Roll back the whole proposal.

## Workload networking

Use “virtual network interface (vNIC)” on first mention for any workload.
Reserve “NIC” for physical hardware. Follow the copy in [Create Orb](screens/compute/README.md#c6),
[Networking](screens/compute/README.md#c22) and [Edit security groups](screens/compute/README.md#c36).
MVP 1 has one vNIC per workload. Omit add, detach and reuse controls.
Multiple vNICs and independent management remain parked.
