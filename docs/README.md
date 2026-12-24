# Nephos documentation

[MVP 1 roadmap](mvp1/README.md) · [Agent guide](../AGENTS.md) · [Architecture](design/README.md)

## How project resources work together

Start with **web-01**, an Orb (virtual machine) in the storefront project. Follow its virtual network interface (vNIC) to the left and its disks to the right.

[![The Orb connects to a subnet through one vNIC. Security groups apply to the vNIC. The Orb uses root and data volumes, with snapshots per volume and optional backups for the whole workload.](resources.svg)](resources.svg)

[View full size](resources.svg) · [Editable draw.io source](resources.drawio)

The example project owns its virtual private cloud (VPC). A workload can also use a VPC shared with its project. The security groups must belong to the same VPC as the vNIC’s subnet.

To edit the diagram, download the source and open it in draw.io. Export the same page as `resources.svg` and commit both files together.

## Development

- [Operating agents for MVP 1](agent-operations.md)
- [Setup](../README.md#getting-started) and [contributing](../CONTRIBUTING.md)
- [Coding standard](CODING_STANDARD.md) and [CI and releases](CI.md)
- [Rust workspace](../crates/) and [SQLite schemas](../database/)
- [Brand assets](../brand/README.md)
- [OpenAPI](../api/nephos-api.yaml) and [Strata pin](../contracts/)
- [GitHub Project administration](../tools/mvp1/README.md)

## Dashboard

[Dashboard implementation guide, 20 design rules and screen audit](design/ux/)

[Implementation and acceptance](design/handoff.md) · [User flows](design/flows/)

Screen IDs | Reference
---|---
A | [Admin](design/screens/admin/)
C | [Compute](design/screens/compute/)
D | [Dark](design/screens/dark/)
F | [Foundations](design/screens/foundations/)
G | [Account](design/screens/account/)
I | [Icons](design/screens/icons/)
N | [Network](design/screens/network/)
O | [Operations](design/screens/operations/)
P | [Principles](design/screens/principles/)
S | [Storage](design/screens/storage/)
T | [Shared](design/screens/shared/)
