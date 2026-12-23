# Creating and renaming resources

[18-page guide](resource-names.pdf) · [Try the interactive preview](index.html) · [Editable rename drawers](rename.drawio) · [Dashboard layout and accessibility](../dashboard.md)

The preview isolates the naming step. It uses the current UTC minute and synthetic IDs. Choose an example within each resource type to inspect or rename it. Choose a response before opening a form to test a conflict, a concurrent rename or read-only access.

## Screen map

| Resource | Create | Rename entry and drawer | Unique within |
| --- | --- | --- | --- |
| Orb | [C5](../screens/compute/C5-create-orb-name-image-size.png) · [D8](../screens/dark/D8-create-orb-name-image-size.png) | [C2 row](../screens/compute/C2-orb-row-menu.png), [C12 details](../screens/compute/C12-orb-details.png) or [C14 More](../screens/compute/C14-more-menu.png) → [Rename Orb](rename-orb.png) | Project workloads |
| Spark | [M2.9](../cpu/M2.9-create-spark.png) | [M2.10](../cpu/M2.10-spark-details.png) → [Rename Spark](rename-spark.png) | Project workloads |
| Cube | [M2.12](../cpu/M2.12-create-cube.png) | [M2.13](M2.13-cube-details-logs.png) → [Rename Cube](rename-cube.png) | Project workloads |
| VPC | [N2](../screens/network/N2-create-vpc.png) | [N13](../screens/network/N13-vpc-actions.png) → [N17](../screens/network/N17-rename-vpc.png) | Owner project |
| Subnet | N2 first subnet or [N14](../screens/network/N14-add-subnet.png) | [N3 row](../screens/network/N3-vpc-subnets.png) → [Rename subnet](rename-subnet.png) | Subnets in the VPC |
| Security group | [N22](../screens/network/N22-create-security-group.png) | [N21](../screens/network/N21-security-group-actions.png) → [N23](../screens/network/N23-rename-security-group.png) | Groups in the VPC |

Spark and Cube are MVP 2. Drawer variants extend their parent screens. Workloads share one project namespace across all three types. Creation must also check hostname availability across projects sharing the target VPC.

## Create

1. Prefill a real editable value once when the form opens. Use the resource prefix and UTC minute, for example `orb-20260731-1950`. Keep the value stable while editing, navigating steps or refreshing other fields. Mirror it in the summary. Give each nested subnet its own input.
2. Omit an untouched or cleared name from the request. For a cleared input show “A name will be assigned when you create this resource.” Show “Automatic” in the summary. Send a nonempty edited name exactly as entered. Workloads start with a lowercase letter and use lowercase letters, digits and dashes up to 63 characters. Network names use 1–63 characters.
3. Show progress and prevent duplicate submits. The server uses the creation minute and resolves conflicts with the first available suffix. A preview can differ across a minute boundary. Use the returned name everywhere, including the key download filename and console handoff. Preserve it on idempotent replay.
4. If the project has no network, show the automatic VPC, subnet and group as `default`, `default-a` and `default`. Preserve default badges by role after rename. Resolve all references by UUIDv7.

## Rename

Open the drawer with the current name selected. Show the unchanged hostname for workloads, CIDR for networks or VPC for groups. Disable Save name until edited. Submit only the new name with the current ETag. A rename can run while a workload is active. Keep the route, selection, IPs, DNS records, hostname, attached resources, rules and power state. Replace visible names in the heading, breadcrumb, list, filters and reference pickers together. Preserve historical audit text.

| Result | Interaction |
| --- | --- |
| Success | Close, restore focus and announce the saved name. If a filter removes the row, focus the list heading. |
| Empty or invalid rename | Keep the draft and focus the field. Explain the violated rule. Clearing never generates a replacement on rename. |
| 409 duplicate | Keep the draft. Explain the relevant scope. Never suffix an explicit name. Avoid disclosing another project's resources. |
| 412 stale | Fetch the latest record, show the current name beside the preserved draft and require review and a new submit. |
| 403 or 404 | Explain lost access or deletion. Remove stale actions, refresh the list and return focus to its heading. |
| Timeout or unavailable service | Retain the draft. Check current state before offering a retry. Never replay a write automatically. |
| Cancel, close or Escape | Discard the draft and return focus without a write. |

## Acceptance checks

- For all six prefixes, create three times in one UTC minute. Expect the base, -1 and -2. Repeat across minute rollover, concurrently and after a lost response. Check an explicit duplicate, cleared input and a 63-character name.
- Rename a running workload, then resolve its original DNS name and check its UUIDv7, guest hostname and uptime. Attempt to reuse that hostname from a shared VPC. Verify the display rename did not release it.
- Rename a default network and a group in use. Check assignments, default badges and rules. Confirm subnet addresses and gateways are unchanged. Exercise both automatic and custom first-subnet names.
- Test every result above, read-only viewers and a role change while editing. Use a labeled modal with contained focus, accessible inline errors, a live success message and visible focus. At 320, 390, 768, 1024 and 1440 pixels verify both themes, reduced motion, zoom and keyboard navigation. Use a full-width drawer on phones with actions reachable when the keyboard opens.
