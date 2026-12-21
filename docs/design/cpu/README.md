# CPU sizing examples

Use vCPUs for input and display. The API stores 1,000 integer millicores per vCPU. Reject extra decimal places without rounding. Show 0.25 for 250 millicores and 2 for 2,000.

| Screen | Behavior |
| --- | --- |
| [Create Orb](../screens/compute/C5-create-orb-name-image-size.png) · [dark](../screens/dark/D8-create-orb-name-image-size.png) | Custom allocations range from 1 to 256 whole vCPUs. Filter fractional sizes out of the picker. |
| [Resize](../screens/compute/C26-resize.png) · [Retry](../screens/compute/C38-retry-placement.png) | Recheck the resolved allocation. Live growth also has to fit boot headroom. |
| [Catalog](../screens/admin/A15-sizes.png) · [Add size](../screens/admin/A57-add-size.png) | Show which workloads can use each size. Editing a size preserves current allocations. |
| [Placement](../screens/admin/A10-placement.png) · [Node](../screens/admin/A5-node-details.png) | Subtract the host reserve before applying overcommit. A 24-thread node with a 0.5 vCPU reserve and 1.5× overcommit offers 35.25 vCPUs. Allocating 15 leaves 20.25. |
| [Node settings](../screens/admin/A40-control-preferences.png) | Set CPU overcommit per node. Clearing the field restores the current cluster default. Save control preferences separately. |
| [Storage pools](../screens/admin/A8-storage-pools.png) · [Pool limits](../screens/admin/A46-pool-thresholds.png) | Each pool has its own disk ratio. A 2 TiB pool at 1.5× allows 3 TiB of promises. The physical block threshold still applies. |
| [Overview](../screens/admin/A1-overview.png) · [dark](../screens/dark/D9-overview.png) | Sum per-node limits. Four nodes with 64 threads in total offer 93 vCPUs at these defaults. Check node health separately for placement. |

## Spark and Cube previews for MVP 2

The fractional examples below illustrate the later workload types. The MVP 1 dashboard only offers Orbs.

- [Create Spark](M2.9-create-spark.png) accepts 0.125 vCPU. The [list](M2.8-sparks.png) and [details](M2.10-spark-details.png) show the same precision.
- [Create Cube](M2.12-create-cube.png) adds 0.25 vCPU to the project. The [list](M2.11-cubes.png) shows allocations without trailing zeros.
- [Project quotas](M2.14-quotas.png) show 16.375 of 32 vCPUs before creation. The preview shows 16.625 afterward. The [cluster overview](M2.16-cluster-overview.png) uses the same units.
