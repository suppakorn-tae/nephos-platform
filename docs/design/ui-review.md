# Review a Nephos screen before replacing it

Apply the [20 console rules and screen findings](ux/README.md) first. Use this checklist for mockups, exports and dashboard changes. Record the screen IDs and the evidence below in the handoff. A successful build or a complete screen inventory cannot establish visual correctness.

## Establish the reference

1. Read [F2 Type and layout](screens/foundations/README.md#f2), [F3 Controls](screens/foundations/README.md#f3) and the [responsive rules](dashboard.md#layout). Open the images at full size. Find the closest existing screen with the same interaction.
2. Keep the last reviewed export for comparison. Identify the user’s task, entry action, active state, primary action and exit. Sketch where each belongs before changing coordinates. Check the flow and contract for required fields.
3. Compare [A4](screens/admin/A4-add-node.png) and [S9](screens/storage/S9-turn-on-backups.png) with their acceptance checks below. See the [revised A21 and its two drawers](dashboard.md#backup-controls).

## Verify the rendered type

Use Inter for UI text, including labels around a command. Use **IBM Plex Mono** for terminal commands, flags, device paths, IDs, IPs and code. F2 specifies 12 px type with 18 px line height for code. Preserve spaces, indentation, line breaks and shell continuations. Reserve room for the copy control. Check the longest supported example.

For the running UI, inspect the actual rendered fonts for the command and a label in browser developer tools. Check the font after loading completes. A CSS family declaration, installed font or SVG attribute alone cannot detect substitution.

For an SVG export on macOS, use the same input, fonts, weights and rendering backend for measurement, proof and final output. Stage the files outside the published screen directory. For example, with an A4 SVG and Poppler available, run the following in a temporary directory.

```sh
export PANGOCAIRO_BACKEND=fc
rsvg-convert -f pdf A4.svg -o A4-proof.pdf
pdffonts A4-proof.pdf
pdftohtml -xml -stdout -hidden A4-proof.pdf | grep -E 'fontspec|sudo stratad|--token|--disk'
rsvg-convert A4.svg -o A4-candidate.png
```

Match the command’s XML font ID to the IBM Plex Mono font entry. Check Inter on surrounding labels and headings. The font list alone can pass if only a device path uses the right font. A4 previously declared IBM Plex Mono but rendered Helvetica with the default macOS backend. A PDF containing raster screenshots cannot prove which fonts were used. If another renderer is used, verify its own output.

## Review placement and behavior

- At the 1440 × 900 desktop reference size, F2 places content at x=80 with the rail or x=272 with pinned navigation. Use the 24 px outer gutter, 16 px panel padding and 16 px gap between panels. Align headings, field edges, rows and actions to the surrounding grid. Follow the existing drawer’s local grid inside a drawer.
- Keep each action next to the item it affects. Use a separate button or link with its own bounds. Never position actions by inserting spaces into headings. Show fields as labeled controls and selections as distinct rows. Keep the form’s primary action in its footer.
- Compare the default, editing, validation and pending states side by side. Open drawers and dialogs from the matching base screen. Check that the background preserves its state and that overlays, text, copy icons and bottom actions stay inside their bounds.
- Inspect full-size exports and the final guide page. Check clipping, wrapping, missing assets, font substitution, unintended shifts and overlapping hit areas. For implemented screens also test keyboard navigation, narrow widths and both themes.

| Screen | Specific acceptance check |
| --- | --- |
| A80–A82 and A4 · Add node | Generate without an inventory. Check that the default command contains only the token flag and explains confirmation on the host. For automation check one intact `--disk` per selected device. Copying preserves the command. |
| A9 and A48 · Service addresses | Check explicit shared mode, the dedicated VIP with its prefix and VLAN, and missing data. Keep both endpoints read-only through lease validation. Verify A4 still names the management address. |
| A21 · Backups | Separate the destination list, system policy and run history. Open the destination editor from Add or Edit. Keep Test connection and Save with that editor. Keep Run now with the system policy. Avoid competing Save buttons or an unrelated form filling an empty column. |
| A70 and A71 · Operation and failure | Open each over the matching A21 state. Keep database copy distinct from encrypted system recovery. Check that the failed destination and recovery action remain visible. |
| S9 · Turn on backups | Put a labeled destination selector in the form before the schedule. A subtitle containing a name and arrow cannot replace the selector. Check long names, no available targets and a failed selection. |

## Hand off the evidence

Include the reference and candidate at the same scale, renderer and font evidence, states inspected, and any remaining defects. Rebuild dependent flows, screen text, guides and contact sheets from the reviewed source. Inspect the final artifacts again. If an exporter fails, keep the previous exports intact until the replacement passes these checks. Mark unverified candidates as drafts and describe the blocker.
