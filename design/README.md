# Nephos × Strata design

[Mixed disks, backup destinations and offline recovery](planning/backup-recovery.md) · A4, A21, S9, SD01, SD05 and SD08.

Start with the [architecture guide](architecture/strata-nephos-design.pdf) for the system model and decision register. For implementation work, read the [handoff](planning/implementation-handoff.md) and the [MVP 1 roadmap](planning/mvp1/README.md).

| Topic | Read | Edit or inspect |
| --- | --- | --- |
| Architecture | [System design](architecture/strata-nephos-design.pdf) | [TeX source](architecture/strata-nephos-design.tex) · [Shared logos](architecture/logo/) |
| API | [API guide](api/nephos-api-design.pdf) | [OpenAPI](api/nephos-api.yaml) · [Generator](api/src/gen_openapi.py) · [Strata protobufs](api/strata/v1/) |
| Database | [Database guide](database/nephos-database-design.pdf) | [Nephos](database/schema.sql) · [Strata cluster](database/strata-cluster.sql) · [Strata node](database/strata-node.sql) · [ER diagram](database/nephos-er.drawio) |
| Interface | [Screen guide](ux-ui/guides/nephos-ui.pdf) · Contact sheets for [MVP 1](ux-ui/guides/nephos-ui-contact-sheets-mvp1.pdf) · [MVP 2](ux-ui/guides/nephos-ui-contact-sheets-mvp2.pdf) · [MVP 3](ux-ui/guides/nephos-ui-contact-sheets-mvp3.pdf) · [All MVPs](ux-ui/guides/nephos-ui-contact-sheets.pdf) | [Screens and flows](ux-ui/README.md) · [Screen index](api/src/hifi-screens.tsv) · [Service icons](ux-ui/icons/README.md) |
| Planning | [Repository ownership](planning/repository-plan.md) · [CI plan](planning/ci-plan.md) | [MVP 1 audit and acceptance tests](planning/mvp1/audit.md) |

The application repositories own the live contracts. Check [Nephos](../nephos-platform/AGENTS.md) and [Strata](../strata/AGENTS.md) when updating the design snapshot.

## Check the design

From the workspace root, run `python3 design/check_design.py`. It checks SQLite constraints, decision coverage, generated API files, RPC references and screen mappings in a temporary directory. Install PyYAML and protobuf for Python 3. Provide `protoc` on PATH, set `PROTOC` to its executable path, or install grpcio-tools.

## Rebuild the guides

Run these commands from the workspace root with TeX Live and latexmk. Keep the three technical guides together in this tree because they share the logos under `architecture/logo/`.

```sh
python3 design/database/src/coverage.py design/architecture/strata-nephos-design.tex design/database design/database/src/coverage.tex
latexmk -cd -pdf design/architecture/strata-nephos-design.tex
latexmk -cd -pdf design/api/nephos-api-design.tex
latexmk -cd -pdf design/database/nephos-database-design.tex
```

For screen exports and the interface PDF, follow the [UI build instructions](ux-ui/README.md#export).
