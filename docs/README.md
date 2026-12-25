# Nephos documentation

[Resource map](resources/README.md) · [Orb example](resources/README.md#orb-example) · [MVP 1 roadmap](mvp1/README.md)

## Architecture

- [Architecture guide](design/README.md) and [full design PDF](design/architecture.pdf)
- [CPU sizing](design/cpu/README.md), [resource naming](design/naming/README.md) and [backup and recovery](design/backup-recovery.md)
- [OpenAPI](../api/nephos-api.yaml), [SQLite schemas](../database/) and [Strata contract](../contracts/)

## Dashboard

[Implementation guide](design/ux/README.md) · [User flows](design/flows/README.md) · [Screen inventory](design/ux/inventory.md) · [Visual review](design/ui-review.md)

| Area | Screen references |
| --- | --- |
| Workloads | [Compute (C)](design/screens/compute/) · [Network (N)](design/screens/network/) · [Storage (S)](design/screens/storage/) |
| Management | [Account (G)](design/screens/account/) · [Admin (A)](design/screens/admin/) · [Operations (O)](design/screens/operations/) |
| Design | [Principles (P)](design/screens/principles/) · [Foundations (F)](design/screens/foundations/) · [Shared (T)](design/screens/shared/) · [Icons (I)](design/screens/icons/) · [Dark mode (D)](design/screens/dark/) |

## Development

- [Setup](../README.md#getting-started), [Rust workspace](../crates/) and [contributing](../CONTRIBUTING.md)
- [Test quickstart](testing.md), [coding standard](CODING_STANDARD.md), [implementation and acceptance](design/handoff.md) and [CI and releases](CI.md)
- [Dashboard behavior](design/dashboard.md) and [brand assets](../brand/README.md)
- [Agent guide](../AGENTS.md), [agent operations](agent-operations.md) and [GitHub Project administration](../tools/mvp1/README.md)
