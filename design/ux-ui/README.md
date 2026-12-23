# Nephos UX and UI

[Browse every source, screen and flow by milestone](review/README.md) · [Console rules and audit](../../nephos-platform/docs/design/ux/README.md) · [Screen to operation map](../../nephos-platform/docs/design/ux/inventory.md)

## Feature references

Edit [A78 Add destination](mvp1/screens/A78-add-destination.png) and [A79 Edit backup schedule](mvp1/screens/A79-edit-backup-schedule.png) on the Cluster administration page of the [MVP 1 source](mvp1/nephos-ui-hifi-mvp1.drawio).

[Review typography, layout and exports](../../nephos-platform/docs/design/ui-review.md) before replacing a screen. Verify the A4 command and the S9 destination field against the acceptance checks.

[Mixed disks, backup destinations and offline recovery](../planning/backup-recovery.md) · A4, A21, S9, SD01, SD05 and SD08.

[18-page naming guide](guides/resource-names.pdf) · [Try resource creation and rename](naming/index.html) · [Editable drawers](naming/rename.drawio) · [Screen map and acceptance checks](../../nephos-platform/docs/design/naming/README.md)

The naming guide covers the automatic path for all six resource types. The Create an Orb flow's `dev-2` is an example of a user-supplied name. Screens C5–C11 show the automatic alternative. Keep the name returned by the server through provisioning and use the shared [rename flow](../../nephos-platform/docs/design/flows/README.md#resource-names) after creation.

[Try Add node](../../nephos-platform/docs/design/add-node.html). Choose example devices or import a Linux inventory, select storage by model and capacity, then generate a simulated command. A80–A82 cover editing and validation. A4 shows the read-only result.

[Open the clickable node preview](../../nephos-platform/docs/design/node.html) in a browser. Select Overview (A5), Workloads (A75), Storage (A76) or Activity (A77) to inspect the same node.

- [Interface guide](guides/nephos-ui.pdf) with all three MVPs, linked flows, and action paths.
- Contact sheets for [MVP 1](guides/nephos-ui-contact-sheets-mvp1.pdf) · [MVP 2](guides/nephos-ui-contact-sheets-mvp2.pdf) · [MVP 3](guides/nephos-ui-contact-sheets-mvp3.pdf) · [All MVPs](guides/nephos-ui-contact-sheets.pdf) for comparing guide pages at a glance.
- `mvp1/`, `mvp2/`, and `mvp3/` contain the editable draw.io files and their PNG exports in `screens/` and `flows/`.
- [Service icons](icons/README.md) include editable SVGs and a [review sheet](icons/nephos-icons-review-sheet.png).
- `scripts/` contains the draw.io export scripts. `guides/` contains the TeX sources beside their PDFs.

## CPU sizing

- [Placement](mvp1/screens/A10-placement.png) shows the per-node reserve and the three relative CPU weights. [Sizes](mvp1/screens/A15-sizes.png) shows catalog compatibility.
- [Create Orb](mvp1/screens/C5-create-orb-name-image-size.png) uses whole vCPUs. [Spark](mvp2/screens/M2.9-create-spark.png) and [Cube](mvp2/screens/M2.12-create-cube.png) accept 0.001 vCPU increments.
- [Quotas](mvp2/screens/M2.14-quotas.png) and [cluster totals](mvp2/screens/M2.16-cluster-overview.png) retain fractional usage.

## Dashboard implementation

Follow the [responsive layouts, motion tokens and data access rules](../../nephos-platform/docs/design/dashboard.md) across all three MVPs.

Use [shadcn/ui](https://github.com/shadcn-ui/ui) for dashboard components within the existing Next.js static export served by Rust/axum (D-100). Keep the dashboard compatible with static hosting. Fetch session and project data from Nephos at runtime.

- Keep shared shadcn/ui components in `components/ui`. Put feature behavior and API calls in the owning feature.
- Map F1 and F2 to theme variables and typography. Use F3–F7 for controls, tables, charts, navigation and feedback. Match the project icons and brand assets. Use D1–D10 as dark theme references.
- Check focus visibility, keyboard operation, dialog focus return, error announcements and table overflow at narrow widths. Compare both themes with the corresponding guide screens.

See the [implementation handoff](../planning/implementation-handoff.md) for the first slice and remaining decisions.

## Export

Install Inter and IBM Plex Mono before exporting. Check the [A4 join command](mvp1/screens/A4-add-node.png) for fixed-width text and the surrounding labels for Inter.

From this directory, export the draw.io sources and rebuild the guides with:

```sh
python3 scripts/export_screens.py
python3 scripts/export_flows.py
latexmk -cd -pdf guides/nephos-ui.tex
python3 scripts/contact_sheets.py
```

### Checking an SVG export

When using librsvg on macOS, use the Fontconfig backend for both the screen and a temporary PDF proof. Measure text with the same family and weight used to render it. For the A4 screen, run these commands from the directory containing the exported SVG.

```sh
PANGOCAIRO_BACKEND=fc rsvg-convert A4.svg -o A4.png
PANGOCAIRO_BACKEND=fc rsvg-convert -f pdf A4.svg -o A4-proof.pdf
pdffonts A4-proof.pdf
```

Run `python3 scripts/check_join_fonts.py /path/to/A4-proof.pdf` from the UX directory to detect fallback on individual command lines, flags, paths and labels.

Verify that the font list includes IBM Plex Mono, Inter Regular and Inter Bold before replacing the screen exports. The interface guide embeds raster screenshots, so inspect the individual SVG proof for font names.

## Tab coverage

The node preview links all four tabs. A6 keeps the selected node when opening its workload list. When a node is unreachable, keep allocations visible and omit stale usage readings. A7, A43 and A44 show removal dialogs over the node view. Dismiss the dialog before switching tabs.

The [shared tab view contracts](../../nephos-platform/docs/design/flows/transitions.md#shared-tab-views) specify entry, scope, parameters, return and error behavior for G11, O1, C11, S3, N3, N7, M2.10, M2.13, M3.7 and M3.10. Use those references when extending the source boards. Verify runtime routing, focus, authorization and reload behavior during implementation.

## Review index

Keep source boards and flow diagrams under each MVP. Keep the published category paths stable for existing tasks. The [library](review/README.md) links every export. The [implementation guide](../../nephos-platform/docs/design/ux/README.md) works from a standalone Nephos checkout.

With Pillow and PyYAML installed, run from this directory with the sibling checkout present.

```sh
python3 -B scripts/audit.py
python3 -B scripts/audit.py --check
```

Assign new IDs in `scripts/review_cases.py`. Review both generated Markdown files and refresh the findings after any visual change. The script checks source IDs, registered screens, flow endpoints, published copies and service SVGs. The check also fails on new dimension, contrast, type or text-boundary warnings. Review the affected layer at full size before resolving each warning. It never replaces artwork.

Regenerate the MVP 1 screen transcripts from the Nephos checkout with `python3 tools/mvp1/ui_reference.py ../design/ux-ui/mvp1 --flow-draft /private/tmp/nephos-flow-edges.md`. Review the raw edges against the curated flow index and keep its additional recovery branches. For G3, G4, G5, G9 and G22, sync the five pages in the account project-sharing source and rebuild its six-page PDF from `project-sharing.tex` in the account directory.

Keep design SVGs in `icons/svg/` and publish byte-identical copies to `nephos-platform/brand/services/`. Update the task generator in Nephos for brief changes and run `python3 tools/mvp1/render.py` from that repo. Leave existing GitHub issues untouched unless publication is requested.
