// Checks O19's confirmation copy, target name, impact text and action permission.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/project/monitoring/delete-dashboard.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { DeleteDashboard } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering triggered an action");
const start = "2026-12-11T11:51:00Z";
const end = "2026-12-18T11:51:00Z";
const dashboard = {
  id: "dashboard-training", project_id: "project-ml", name: "Training overview",
  charts: [
    { title: "CPU utilization by Orb", query: { metric: "orb.cpu.utilization", start, end }, range: "6h" },
    { title: "Memory usage by Orb", query: { metric: "orb.memory.utilization", start, end }, range: "6h" },
  ],
  created_at: "2026-12-14T04:00:00Z", updated_at: "2026-12-15T04:00:00Z", etag: '"dash-training-v1"',
};

const render = overrides => renderToStaticMarkup(createElement(DeleteDashboard, {
  projectId: "project-ml", projectName: "ml", dashboard,
  canDelete: true, pending: false,
  onDelete: unexpected, onCancel: unexpected,
  ...overrides,
}));

test("O19 renders the target name, impact text and permitted actions", () => {
  const markup = render();
  assert.match(markup, /<dialog[^>]*delete-dashboard-dialog/);
  assert.match(markup, /role="alertdialog"/);
  assert.match(markup, />Delete Training overview\?</);
  assert.match(markup, /The dashboard and its saved chart queries will be removed from ml\. Recorded metrics and alert policies stay available\./);
  assert.match(markup, />Cancel</);
  assert.match(markup, />Delete</);
  // A permitted, idle confirmation offers no disabled or busy affordance.
  assert.doesNotMatch(markup, /aria-disabled|aria-busy/);
});

test("O19 renders alternate values and blocks deletion without permission", () => {
  const markup = render({
    dashboard: { ...dashboard, id: "dashboard-capacity", name: "Capacity", etag: undefined },
    canDelete: false,
    failure: { instruction: "Another member deleted this dashboard first (PRECONDITION_FAILED).", requestId: "precondition-412" },
  });
  assert.match(markup, />Delete Capacity\?</);
  assert.match(markup, /The dashboard and its saved chart queries will be removed from ml\./);
  assert.match(markup, /Couldn’t delete the dashboard\./);
  assert.match(markup, /Another member deleted this dashboard first/);
  assert.match(markup, /Request ID precondition-412\./);
  assert.match(markup, /You need permission to delete dashboards\./);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*data-variant="destructive"/);
});

test("O19 renders the pending deletion without offering a second mutation", () => {
  const markup = render({ pending: true });
  assert.match(markup, /Deleting…/);
  assert.match(markup, /aria-busy="true"/);
  assert.doesNotMatch(markup, /You need permission/);
});
