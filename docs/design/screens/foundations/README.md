# Foundations

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## F1

[Color](F1-color.png)

Light · Body text on Panel 17.8 : 1 · Muted on Panel 6.2 : 1 · SURFACES · Page · #F4F5F7 · Panel · #FFFFFF · Subtle · #F8F9FB · Hover · #F1F3F6 · Border · #E2E5EA · Input border · #758198 · TEXT · Primary · #141820 · Secondary · #3B4351 · Muted · #566274 · Faint · #606B7C · ACTION AND TOP BAR · Action · #2F5CE6 · Action hover · #2449C2 · Selected · #EDF2FF · Top bar · #0F1623 · Top field · #1D2636 · Top text · #E8ECF2 · STATUS · Success · #127342 on #E7F5ED · Warning · #8F5600 on #FFF6E0 · Error · #C9302C on #FDEDEC · Info · #2563EB on #EDF3FF · CHART SERIES · Series 1 · #4C6EF5 · Series 2 · #12A594 · Series 3 · #E8590C · Series 4 · #AE3EC9 · Series 5 · #D9A000 · Series 6 · #E64980 · Dark · Body text on Panel 13.9 : 1 · Muted on Panel 6.3 : 1 · #131416 · #1C1E21 · #202226 · #272A2E · #2E3135 · #8394B2 · #E8EAED · #C4C8CE · #9AA0A8 · #959DA8 · #8AB4F8 · #A8C7FA · #1D2A40 · #2A2D31 · #5BC48A on #16291E · #F3BE55 on #2C2516 · #F28B82 on #33201F · #8AB4F8 on #1A2537 · #4FD1B7 · #F6A05A · #C58AF9 · #FDD663 · #FF8BCB

## F2

[Type and layout](F2-type-and-layout.png)

Type · Inter · One family, three weights in use. Numbers in tables use tabular figures. · Overview · Stat value · 22 / 28 · Semibold · Orbs · Page title · 20 / 32 · Semibold · Create Orb · Drawer and dialog title · 17 / 26 · Semibold · Details · Panel title · 14 / 20 · Semibold · Stop and move · Button, table header, emphasis · 13 / 20 · Semibold · Runs on forge-1 with 2 vCPU and 4 GiB. · Body, table cell, field value · 13 / 20 · Regular · Shown to project members only. · Helper text, chart axis, crumbs · 12 / 16 · Regular · NETWORKING · Group label, badge · 11 / 16 · Semibold, caps · 10.0.1.21 · sha256:9f2c…e41a · IDs, IPs, code (IBM Plex Mono) · 12 / 18 · Mono · Sentence case everywhere. Buttons start with a verb. Units follow numbers: 8 GiB, 4 vCPU, 120 ms. · Layout and spacing · The screen at 40 %. Content keeps an 80 px left edge with the rail, 272 px pinned. · Crumbs, title, actions · Panels and tables · Top bar 48 · Rail 56 · Gutter 24 · panel padding 16 · gap between panels 16 · right margin 24 · SPACING · 4 · 8 · 12 · 16 · 24 · 32 · 48 · RADIUS AND HEIGHT · Badge 3 · Control 4 · Panel 6 · Dialog 8 · Desktop controls 32, rows 40 or 52, top bar 48. On touch screens, allow at least 44 px per control and row. Keep targets separate.

## F3

[Controls](F3-controls.png)

Controls · BUTTONS · Create Orb · Start · Actions · Delete · Remove · View logs · One primary per view. Danger only on the final step. Icon buttons always have a tooltip. · FIELDS · Name · web-1 · Lowercase letters, numbers and dashes. · Web 1 · Use lowercase letters, numbers and dashes. · Node · Any node · Image · ubuntu-24.04 · vCPU · 4 · CHOICES · Start after create · Delete disks too · 3 of 8 selected · Cold move · Stops the Orb, copies disks, starts it on the target. · Live move · Parked for now · Auto-refresh · Show stopped Orbs · Range · 1 day · STATUS · Running · Creating · Stopped · Degraded · Failed · A dot and a word, never color alone. Busy states use a ring. Status text stays Secondary; the dot carries the color. · BADGES · Local · SSO · Leader · Over quota · Draining · Admins · Default · Badges label a thing. They never act as buttons. · TABS AND METERS · Details · Observability · Disks · Network · 40 of 64 · Memory · 238 of 256 GiB · Pseudo public IPs · 8 of 8 · Meters turn yellow at 90 % and red at the limit.

## F4

[Tables](F4-tables.png)

Tables · Use a toolbar, sortable headers, row actions and a pager. Rows are 40 px on desktop and at least 44 px on touch screens. · Orbs · (6) · Create Orb · Actions · Filter by name, IP or label · Node: any · Clear filters · Name · Status · Image · Size · Private IP · Node · dev-1 · Running · Ubuntu 24.04 · n1.medium · 2 vCPU · 4 GiB · 10.0.1.21 · forge-1 · train-3 · n1.large · 4 vCPU · 8 GiB · 10.0.1.30 · db-1 · Unknown · Debian 13 · 10.0.1.12 · forge-2 · web-1 · Rocky Linux 10 · n1.small · 1 vCPU · 1 GiB · 10.0.1.13 · hestia · scratch-2 · Stopped · Alpine 3.22 · 10.0.1.40 · ci-runner · Failed · custom · 6 vCPU · 12 GiB · — · Rows per page · 25 · 1–6 of 6 · 1 · 2 · 3 · 4 · 5 · 6 · 7 · 8 · 9 · 10 · Title and count · Count is the full total, not the page. · Filter · Searches every text column as you type. · Filter chips · One per active filter; x removes it. · Column settings · Show, hide and reorder; remembered per user. · Sort · Click a header. The arrow shows direction. · Select · Checkboxes unlock Actions for many rows. · The only link in a row. Opens the details page. · Dot and word. Updates without a reload. · Row menu · Same actions as the details page header. · Pager · Rows per page and page arrows at the bottom. · Empty, loading, no-result and error states use the same panel. See 9 · Navigation and states.

## F5

[Charts and time range](F5-charts-and-time-range.png)

Charts and time range · Modeled on GCP Metrics Explorer. Every chart can change its metric, grouping and time range. · 1 hour · 6 hours · 1 day · 7 days · 30 days · Custom · 17 Dec, 18:51 – 18 Dec, 18:51 (UTC+7) · Auto-refresh: 1 min · CPU utilization · Orb · mean, grouped by Orb · 100% · 75% · 50% · 25% · 0% · 18:00 · 00:00 · 06:00 · 12:00 · Alert: 80% · 18 Dec, 09:24 · train-3 · 39% · dev-1 · 24% · web-1 · 14% · 1 · 2 · 3 · 4 · 5 · 6 · 7 · 8 · 9 · Presets · 1 hour to 30 days. Applies to every chart on the page. · Custom range · Calendar with times. Shows the time zone. · Auto-refresh · Every minute for ranges up to 1 day. · Title and query · Metric, aggregation and grouping in plain words. · Chart menu · Open in Metrics explorer, download CSV, full screen. · Y axis · Unit on the axis. Percent charts stop at 100. · Hover · A crosshair and a tooltip with every series at that time. · Threshold · Dashed line from an alert rule, labeled. · Legend · Click to hide a series; shift-click to show only one. · Drag across a chart to zoom into that range. Double-click to zoom out. Charts share the crosshair on one page. · SMALL CHARTS · CPU · 41 % · Memory · 6.1 of 8 GiB · Disk read · 12 MiB/s · Stat tiles carry a sparkline for the last hour and open the full chart on click.

## F6

[Top bar and side menu](F6-top-bar-and-side-menu.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · 1 · 2 · 3 · 4 · 5 · 6 · 7 · 8 · 9 · Top bar and side menu · Menu · Opens and pins the side menu. · Logo · Goes to the project dashboard. · All 12 services, favorites and recent pages. · Project · Switch project or create one. Shows the description. · Search · Resources, services and docs. Press / to focus. · Cluster status · Health and quorum. Opens a summary. · Notifications · Alerts and finished long tasks. · Help · Docs, API reference, shortcuts, what is new. · Account · Profile, SSH keys, theme, sign out. · Page header · Orb · Orbs · dev-1 · Running · More · Connect · Stop · Ubuntu 24.04 on forge-1 · 2 vCPU · 4 GiB · created 2 Dec 2026 · Details · Observability · Disks · Network · Snapshots · Breadcrumbs · Project, service, list. · Title and status · Resource name with its live status. · Actions · Common actions; the rest under More. · Summary · What it is and where it runs. · Tabs · Same order on every resource. · Side menu states · Rail · Default on every screen. 56 px. · Hover · Opens over the page. 248 px. · Pinned · Pushes the page. 248 px. · The menu shows one service: its icon and name on top, then only its pages. Project pages live on the dashboard. Other services open from Services. Labels never truncate; the open menu is wide enough for the longest one. The rail shows a tooltip for each glyph.

## F7

[Feedback](F7-feedback.png)

Feedback · Say what happened and what to do next. Errors carry a request ID for support. · NOTICES · INSIDE A PAGE · Presets are copied, not linked. Editing these rules never changes the preset. · boreas joined. It takes new Orbs now. · Quorum holds with 2 of 3. Losing one more control node stops changes. · View nodes · Couldn’t reach the API. Lists below may be out of date. · Try again · TOASTS · AFTER AN ACTION · dev-1 created · Running on forge-1 at 10.0.1.21. · Couldn’t snapshot db-1 · forge-2 isn’t answering. Request ID 7f3a91. · Success closes after 6 s. Errors stay until closed. Toasts stack at the bottom right. · Delete web-1? · This stops the Orb and deletes its boot disk. Snapshots stay. You can’t undo this. · Type web-1 to confirm · Enter the Orb name · Delete · Cancel · Dialogs only for a choice that can’t wait or can’t be undone. Forms open in a drawer from the right. · TOOLTIP · Only owners can delete Orbs in ml. · Disabled controls always say why on hover.
