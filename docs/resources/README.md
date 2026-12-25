# MVP 1 resource map

[Documentation](../README.md) · [Architecture](../design/README.md) · [MVP 1 roadmap](../mvp1/README.md)

Start with **Project & Orb** in the middle. Follow the arrows to networking and storage. The top row shows what the platform and accounts provide. The bottom row covers monitoring, operations and system recovery.

[![Nephos MVP 1 resource map showing how accounts, cluster nodes and catalogs support project workloads, networks, volumes and backups.](mvp1-map.svg)](mvp1-map.svg)

[View full map](mvp1-map.svg) · [Editable draw.io source](mvp1-map.drawio)

The map shows planned MVP 1 scope. For individual operations, see the entries marked `x-mvp: 1` in the [API contract](../../api/nephos-api.yaml). The [backup guide](../design/backup-recovery.md) explains how Orb backups differ from system archives.

## Orb example

Start with **web-01**, an Orb (virtual machine) in the storefront project. Follow its virtual network interface (vNIC) to the left and its disks to the right.

[![The Orb connects to a subnet through one vNIC. Security groups apply to the vNIC. The Orb uses root and data volumes, with snapshots per volume and optional backups for the whole workload.](orb.svg)](orb.svg)

[View full size](orb.svg) · [Editable draw.io source](orb.drawio)

The example project owns its virtual private cloud (VPC). A workload can also use a VPC shared with its project. The security groups must belong to the same VPC as the vNIC’s subnet.

## Editing the diagrams

To edit either diagram, open its source in draw.io. Export the page as an SVG with the same base name and commit both files together.
