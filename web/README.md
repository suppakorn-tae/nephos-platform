<!-- Documents the dashboard package and its build checks. -->

# Dashboard build

Use the Node version in `.node-version` and the pnpm version in `package.json`.
From `web/`, run `pnpm install --frozen-lockfile` and `pnpm build` to generate
the static export in `out/`.

Run `pnpm lint`, `pnpm typecheck`, and `pnpm test` to check the dashboard source
and installed toolchain. After building, `pnpm test:e2e` installs headless
Chromium and checks the export using a temporary loopback server.
