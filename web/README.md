<!-- Documents the dashboard package and its build checks. -->

# Dashboard build

[Dashboard implementation guide, 20 design rules and screen audit](../docs/design/ux/)

Use the Node version in `.node-version` and the pnpm version in `package.json`.
From `web/`, run `pnpm install --frozen-lockfile` and `pnpm build` to generate
the static export in `out/`.

Run `pnpm lint`, `pnpm typecheck`, and `pnpm test` to check the dashboard source
and installed toolchain. After building, `pnpm test:e2e` installs headless
Chromium and checks the export using a temporary loopback server. The shared
controls tests mount a Playwright-only fixture with the compiled dashboard
styles, injected mutation outcomes and a controlled browser clock. Run them
after building with `pnpm exec playwright test shared-controls.spec.mjs`.

## Projects and the API client

See [dashboard behavior](../docs/design/dashboard.md) for breakpoints, reduced motion and data ownership.
The static route `/projects/` uses the same-origin session and projects endpoints. The browser tests intercept both requests with synthetic results.

From the repository root run `python3 ci/dashboard_client.py` after changing the login, getSession or listProjects contract. Commit the regenerated `web/data/contract.ts`. The quality suite checks it against OpenAPI. The wordmark in `public/nephos.svg` comes from `brand/logo/nephos-logo-dark.svg`.

## Interactive development

Run `pnpm dev:mock` and open the [dashboard launcher](http://127.0.0.1:3000/mock/).
Choose a scenario and then any account, project or administrative screen.
The development server runs on loopback. It uses a synthetic administrator
session and local fixtures. Dashboard edits reload automatically. Restart
after editing server fixtures. Set `PORT` to choose another port.

The launcher links every exported route. Unimplemented screens still show
their existing route shells. Use synthetic values only. Sign-in accepts a
demo login, and sign-out does not revoke the synthetic session. Writes are
unsupported. The event stream stays connected without sending updates.
No request is forwarded to a live API.

Use `?mock=empty` for empty lists, `?mock=slow` for delayed reads or
`?mock=error` for failed reads. `?mock=paged` supplies 56 projects.
The server uses the same-origin Referer header so each tab can have its own
scenario. Navigating to a URL without the parameter restores default data.
