<!-- Defines interaction, layout and data boundaries for the Nephos dashboard. -->

# Dashboard behavior across MVP 1–3

[Resource naming flows and acceptance checks](naming/README.md) · [Interactive preview](naming/index.html)

Use [G3 Projects](screens/account/G3-projects.png) and the [read-only directory](../../web/app/projects/page.tsx) as the first example. The desktop guide sets the visual hierarchy. Keep all core actions and information reachable at every width.

## Layout

| Viewport | Navigation and forms | Lists and details |
| --- | --- | --- |
| Phone, below 48rem | Open navigation on demand. Stack fields and actions. Use a full-width detail view. | Keep identity first. Render each row as a labeled group with its actions. Wrap long values. |
| Tablet, 48rem to below 64rem | Collapse navigation to a rail. Keep related fields together if labels fit. | Use compact columns. Move secondary details below their parent if needed. |
| Desktop, 64rem and up | Show persistent navigation. Cap content width and group related fields. | Align columns and keep actions near their targets. |

Use one DOM order across widths. Keep touch targets at least 44px tall and preserve visible keyboard focus. For a comparison matrix that needs two axes, give the matrix a named, keyboard-scrollable region. Keep the document itself within the viewport. Never hide a permission, risk warning or required field to make a layout fit.

## Motion

Use the [shared CSS tokens](../../web/app/dashboard.css). Apply motion only inside the no-preference media query. Hover and press feedback takes 120ms. A newly loaded list or panel may fade in over 180ms with up to 4px of travel. Avoid per-row delays, animating live counters and layout shifts. Never delay focus, announcements or completion until an animation ends. With reduced motion, change state immediately and retain textual loading, error and success feedback.

## Data access

1. The route renders the current state. A feature hook owns the request lifetime, pagination, refresh and cancellation. On identity or project change, discard the previous result and page tokens, abort requests and close streams. Ignore late completions.
2. Use the [dashboard client](../../web/data/client.ts) for same-origin requests. Generate bindings from OpenAPI. Validate responses before rendering. Keep credentials and session tokens out of URLs, persistent browser storage, logs and error messages. Send CSRF and concurrency headers where the operation requires them. Never retry a write automatically.
3. Axum must authenticate each request and derive the account from its session. Enforce permissions again on the server. Pass the authenticated account to the [store](../../crates/nephos-store/src/store.rs). Read membership and data in one short snapshot. Start a fresh snapshot for each request. Send mutations through the versioned Strata proposal path described in [the architecture](architecture.tex#L724). Never write through a read snapshot.

Open the existing replica with `SqliteStore::open(path)`. Take one `Store::snapshot()` per request. Use `projects_for(account_id)` for memberships or `project_summary(account_id, project_id)` for Orb, volume and VPC counts and the latest activity timestamp. An inaccessible or missing project returns `None`. Drop the snapshot before external I/O. Add feature queries under [the SQLite adapter](../../crates/nephos-store/src/sqlite/mod.rs) and test them against the checked-in schema.

The first slice covers login and project-list client calls and local SQLite project reads. Serving authenticated operations, applying writes and completing the G3 creation and navigation flows remain separate tasks. Use synthetic API responses for browser checks until those routes exist.

## Acceptance checks

- At 320, 390, 768, 1024 and 1440 CSS pixels, verify long names and descriptions, keyboard access, readable role labels and no document overflow. Repeat with zoom, both themes and reduced motion.
- Test loading, empty results, malformed responses, filtering, page changes, expired sessions and recovery. A failed refresh must clear stale project data.
- Verify a membership removal during a snapshot leaves that read consistent and excludes the project on the next read. Test live session revocation again when the HTTP handlers are connected.
