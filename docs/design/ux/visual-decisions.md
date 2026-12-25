# Visual decisions across the console

[Screen inventory](inventory.md) · [Implementation guidance](README.md#showing-relationships-and-quantities)

The review grouped all 384 screens by task, then checked the active layer for comparisons, timing, dependencies and irreversible changes. The 39 revisions below use the data already visible to the user. The other 345 retain their existing charts, tables, controls or short messages. Menus and secret displays need direct actions. Progress panels need observed steps, with no estimate inferred from step count.

Keep labels and exact values available without color or hover. Stack related items in reading order on small screens. Distinguish missing values from zero and selected targets from confirmed results. A line between resources describes a relationship. Reachability requires separate evidence.

Screen | Decision supported
---|---
[C21 · disks](../screens/compute/C21-disks.png) | Compare remaining GiB beside percentage used. Subtract Volume.used_bytes from size_gib converted to bytes before rounding. Hide the comparison for missing or stale readings.
[C22 · networking](../screens/compute/C22-networking.png) | Trace the selected Orb through its vNIC to the subnet and VPC. Lines show attachment only.
[S5 · grow volume](../screens/storage/S5-grow-volume.png) | Split the proposed disk size into current capacity and irreversible growth.
[S13 · detach volume](../screens/storage/S13-detach-volume.png) | Show the disk remaining on its node after detachment.
[S15 · delete snapshot](../screens/storage/S15-delete-snapshot.png) | Distinguish the lost snapshot from the retained disk.
[S16 · volume from snapshot](../screens/storage/S16-volume-from-snapshot.png) | Show the snapshot and its detached copy as distinct resources.
[S17 · wrong node](../screens/storage/S17-wrong-node.png) | Compare node identities before attaching. A failed match blocks attachment.
[S21 · replace disks](../screens/storage/S21-replace-disks.png) | Map each restore point to the disk it overwrites. Block unresolved or ambiguous targets.
[N15 · subnet range conflict](../screens/network/N15-subnet-range-conflict.png) | Align both CIDRs on the same address axis. Count all addresses, including reserved ones. Check the full authorized listSubnets result and keep server validation.
[N16 · subnet in use](../screens/network/N16-subnet-in-use.png) | Show the subnet and its workload dependency without inventing names.
[N18 · vpc in use](../screens/network/N18-vpc-in-use.png) | Distinguish subnet membership from sharing with another project.
[N20 · sharing in use](../screens/network/N20-sharing-in-use.png) | Trace the shared network to workloads in the consuming project.
[N25 · group in use](../screens/network/N25-group-in-use.png) | Show each attached Orb before the group can be removed.
[N27 · move pseudo public ip](../screens/network/N27-move-pseudo-public-ip.png) | Compare the current and proposed Orb before transferring the address.
[N28 · unassign address](../screens/network/N28-unassign-address.png) | Show that the project keeps the address after unassignment.
[N29 · release address](../screens/network/N29-release-address.png) | Show return to the shared pool and loss of the allocation.
[N30 · allowed orbs](../screens/network/N30-allowed-orbs.png) | Distinguish the current holder from eligible Orbs. Never infer failover order.
[O23 · preview condition](../screens/operations/O23-preview-condition.png) | Compare uninterrupted time above threshold to the required duration. Only use continuous evaluated samples. Hide elapsed time across gaps or when evaluation rules are unknown. Never infer notification delivery.
[O30 · project still in use](../screens/operations/O30-project-still-in-use.png) | Compare blocking resource counts on one scale. Do not turn them into a completion percentage. Hide unavailable counts instead of treating them as zero.
[A46 · pool thresholds](../screens/admin/A46-pool-thresholds.png) | Compare promised space with the proposed logical limit independently of physical usage.
[A47 · invalid pool limits](../screens/admin/A47-invalid-pool-limits.png) | Compare draft thresholds on one percentage scale. Preserve the last saved values.
[A48 · unsafe lease timing](../screens/admin/A48-unsafe-lease-timing.png) | Place lease and drift on one scale against the election timeout. Equality is invalid.
[A69 · pool in use](../screens/admin/A69-pool-in-use.png) | Trace the allocation from its pool to the Orb preventing deletion.
[A71 · backup folder full](../screens/admin/A71-backup-folder-full.png) | Show the full destination using measured capacity and remaining space. A failed run alone cannot establish a usage percentage.
[M2.2 · tailscale](../ux/examples/M2.2-tailscale.png) | Separate route advertisement from approval and reachability.
[M2.4 · cloudflare tunnel](../ux/examples/M2.4-cloudflare-tunnel.png) | Show where public HTTPS terminates and which protocol reaches the selected origin.
[M2.5 · publish hostname](../ux/examples/M2.5-publish-hostname.png) | Preview the public hostname and the selected upstream protocol and port.
[M2.20 · disconnect tailscale](../ux/examples/M2.20-disconnect-tailscale.png) | Show the advertised range that loses its routers when the tailnet disconnects.
[M2.23 · edit cloudflare tunnel](../ux/examples/M2.23-edit-cloudflare-tunnel.png) | Show the tunnel and both proposed replicas without displaying credentials.
[M2.24 · edit published hostname](../ux/examples/M2.24-edit-published-hostname.png) | Preview the public hostname and the selected upstream protocol and port.
[M2.25 · unpublish hostname](../ux/examples/M2.25-unpublish-hostname.png) | Distinguish the removed public route from the running Orb.
[M2.26 · disconnect tunnel](../ux/examples/M2.26-disconnect-tunnel.png) | Connect each affected hostname to its own upstream service.
[M2.49 · remove peering](../ux/examples/M2.49-remove-peering.png) | Identify both peering endpoints and the connection being removed.
[M2.50 · overlapping vpc ranges](../ux/examples/M2.50-overlapping-vpc-ranges.png) | Compare identical network bounds on the same axis. Block overlapping ranges.
[M3.7 · iam account tokens](../ux/examples/M3.7-iam-account-tokens.png) | Trace the active token to its IAM account and project. Keep expired credentials outside the active path.
[M3.15 · expired token](../ux/examples/M3.15-expired-token.png) | Order last use and expiry without implying continuous activity.
[M3.18 · disable iam account](../ux/examples/M3.18-disable-iam-account.png) | Show account-wide impact on its tokens.
[M3.22 · revoke iam token](../ux/examples/M3.22-revoke-iam-token.png) | Contrast single-token revocation with account-wide disablement.
[M3.26 · cli operation status](../ux/examples/M3.26-cli-operation-status.png) | Separate client wait duration from server work. A timeout is not a cancellation.
