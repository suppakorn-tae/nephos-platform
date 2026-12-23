# A21 · Backup controls

[Backups](../screens/admin/A21-backups.png) · [Add destination](A21-add.png) · [Edit schedule](A21-schedule.png) · [Recovery guide](../backup-recovery.md)

## Destinations

The primary **+ Add destination** button opens a drawer. Each row has **Test connection** and a **More actions** menu for Edit and Remove. Give the menu button an accessible name that includes the destination name and a tooltip. Keep actions separate from the heading.

![A21 destination list, system backup and recent runs](../screens/admin/A21-backups.png)

Show fields for the chosen target only. For SMB3 use a share and write-only credentials. For USB use the host and filesystem UUID. For an existing mount use its absolute path and expected identity. Only verified external storage qualifies for system backups. A successful test applies to the current inputs. Changing the target invalidates it. Keep errors in the drawer, preserve the draft and disable submission until verification succeeds.

![Add destination after a successful NFSv4 connection test](A21-add.png)

## System backup schedule

**Edit schedule** opens the current policy. **Run now** uses the saved policy. **Edit settings** owns the destination, encryption recipient and retention. Keep the offline private key outside Nephos.

![Schedule editor showing editable Sunday and time controls](A21-schedule.png)

Choosing a suggestion fills the draft. The user can change any value before saving. Show the next occurrence in UTC immediately and announce changes. Use the same UTC interpretation for the preview and the scheduler.

| Suggestion | Editable fields | Example saved cron |
| --- | --- | --- |
| Daily at 02:00 | Time | `0 2 * * *` |
| Weekly on Sunday at 03:00 | Day of week and time | `0 3 * * 0` |
| Monthly on the 1st at 04:00 | Day of month and time | `0 4 1 * *` |

Explain skipped months when the selected day does not exist. Custom exposes a validated five-field cron expression. Keep existing custom values intact unless the user changes them. Turn off schedule stages a null cron and keeps manual runs and existing backups available. Suggestions never enable a schedule automatically.

Save schedule submits the complete policy with its current ETag. On conflict, preserve the draft and offer a reload. Cancel, Escape and Close make no changes and return focus to the trigger. Keep focus in the active drawer and use a full-width form on phones.

## Visual evidence

Compared the 1440 × 900 desktop exports with F2 and F3. A70 and A71 use the same background as A21. The SVG proofs rendered with Fontconfig showed Inter Regular and Bold and mapped the NFS source and export path to IBM Plex Mono. Keyboard, responsive and live API behavior remain implementation checks.

Editable states are [Add destination](A21-add.drawio) and [Edit schedule](A21-schedule.drawio).
