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

Run `pnpm dev:mock` and open [Projects](http://127.0.0.1:3000/projects/).
The local Next.js development server serves a synthetic session and projects
on loopback. Dashboard edits reload automatically. Restart after changing
the fixture module. Set `PORT` to use another port.

Append `?mock=empty`, `?mock=slow`, `?mock=error` or `?mock=paged` to
the Projects URL to inspect different states. The mock server reads the
same-origin Referer header to keep scenarios independent across tabs.
The static export does not include the mock API.

This preview covers directory reads. It does not persist writes or connect to a live API.
