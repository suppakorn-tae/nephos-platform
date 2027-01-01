// S8 and S37 render coverage without a browser or API server.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../app/project/backups/backup-policies-view.tsx", import.meta.url))],
  bundle: true, jsx: "automatic", platform: "node", format: "esm", packages: "external", write: false,
  loader: { ".css": "empty" },
  alias: { "next/navigation": "next/navigation.js" },
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { BackupPoliciesView } = await import(source);
hooks.deregister();

const inert = () => assert.fail("Rendering S8 must not emit an action");
const row = {
  workload: { id: "orb-batch", name: "batch-2" }, enabled: true, etag: '"snapshot"',
  mode: "interval", every_n: 2, unit: "month", keep_last: 6,
  enabled_at: "2026-10-15T02:30:00Z", next_run_at: "2026-12-15T02:30:00Z",
};
const ready = {
  kind: "ready", query: { q: "", policy: "", order_by: "orb", page_size: 10 },
  result: { items: [row], total_size: 11, next_page_token: "next" },
  now: "2026-12-14T20:00:00Z", pageNumber: 1, offset: 0, hiddenColumns: [],
  onPage: inert, onQueryChange: inert, onColumnChange: inert,
};
const render = state => renderToStaticMarkup(createElement(BackupPoliciesView, {
  projectId: "project-a", projectName: "Research", state, onAction: inert,
}));

test("S8 uses the owner’s schedule, ordering, selection, pagination and action grants", () => {
  const member = render({
    ...ready, selectedOrbId: row.workload.id,
    allowedActions: () => ["editSchedule", "reviewDisable", "restorePoints"],
  });
  assert.match(member, /Orbs <span>\(11\)/);
  assert.match(member, /aria-sort="ascending"/);
  assert.match(member, /aria-current="true"[^>]*>.*batch-2/);
  assert.match(member, /Every 2 months/);
  assert.match(member, /Tomorrow, 02:30/);
  assert.match(member, /6 runs/);
  assert.match(member, /1–1 of 11/);
  assert.match(member, /Edit schedule/);
  assert.doesNotMatch(member, /Back up now/);

  const off = { workload: { id: "orb-archive", name: "archive-4" }, enabled: false, etag: '"off"' };
  const viewer = render({
    ...ready, result: { items: [off], total_size: 1 }, hiddenColumns: ["size"],
    allowedActions: () => ["restorePoints"],
  });
  assert.match(viewer, /archive-4/);
  assert.match(viewer, /Off/);
  assert.match(viewer, /Restore points/);
  assert.doesNotMatch(viewer, /batch-2|Edit schedule|Turn on backups|Actions for|Size on NAS|undefined GiB/);
});

test("U35-S37 renders a closed actions trigger only for a permitted enabled policy", () => {
  const member = render({ ...ready, allowedActions: () => ["reviewDisable"] });
  assert.match(member, /aria-label="Actions for batch-2"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(member, /Turn off backups/);

  const viewer = render({ ...ready, allowedActions: () => ["restorePoints"] });
  assert.match(viewer, /Restore points/);
  assert.doesNotMatch(viewer, /Actions for batch-2/);
});

test("S8 explains read failure and offers retry", () => {
  const result = render({ kind: "error", instruction: "Refresh the project policies.", requestId: "policy-read-failed" });
  assert.match(result, /Refresh the project policies/);
  assert.match(result, /policy-read-failed/);
  assert.match(result, /Retry/);
  assert.doesNotMatch(result, /Actions for/);
});
