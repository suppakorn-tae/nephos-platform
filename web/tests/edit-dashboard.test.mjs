// Checks O18's controlled drawer, current values, chart slots and action permission.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/project/monitoring/edit-dashboard.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { EditDashboard } = await import(source);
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

const render = overrides => renderToStaticMarkup(createElement(EditDashboard, {
  projectId: "project-ml", projectName: "ml", dashboard,
  draft: { name: "Training overview", slots: ["0", "1"], range: "6h" },
  canSave: true, pending: false,
  onDraftChange: unexpected, onSubmit: unexpected, onClose: unexpected,
  ...overrides,
}));

test("O18 renders the saved name, chart slots, time range and permitted actions", () => {
  const markup = render();
  assert.match(markup, /<dialog[^>]*edit-dashboard-drawer/);
  assert.match(markup, />Edit dashboard</);
  assert.match(markup, />Project ml \/ Save dashboard</);
  assert.match(markup, />Dashboard name</);
  assert.match(markup, />Chart 1</);
  assert.match(markup, />Chart 2</);
  assert.match(markup, />Time range</);
  assert.match(markup, /value="Training overview"/);
  assert.match(markup, /CPU utilization by Orb/);
  assert.match(markup, /Memory usage by Orb/);
  assert.match(markup, /Last 6 hours/);
  assert.match(markup, /Changing a saved chart leaves the underlying metric samples intact\./);
  assert.match(markup, />Cancel</);
  assert.match(markup, />Save dashboard</);
  // The hidden Radix bubble select is always disabled; the visible controls are not.
  assert.doesNotMatch(markup, /aria-disabled|readOnly/);
  assert.doesNotMatch(markup, /role="combobox"[^>]*disabled/);
});

test("O18 renders alternate values and preserves the rejected draft when saving is unavailable", () => {
  const markup = render({
    canSave: false,
    draft: { name: "  ", slots: ["7", "1"], range: "9h" },
    failure: { instruction: "Another member saved this dashboard first (PRECONDITION_FAILED).", requestId: "precondition-412" },
  });
  assert.match(markup, /Couldn’t save the dashboard\./);
  assert.match(markup, /Another member saved this dashboard first/);
  assert.match(markup, /Request ID precondition-412\./);
  assert.match(markup, /You need permission to edit dashboards\./);
  assert.match(markup, /Enter a dashboard name with 1 to 100 characters\./);
  // The stale slot index falls back to its position; the unknown window falls back to saved ranges.
  assert.match(markup, /data-value="0"[^>]*>\s*<span[^>]*>CPU utilization by Orb/);
  assert.match(markup, /data-value="1"[^>]*>\s*<span[^>]*>Memory usage by Orb/);
  assert.match(markup, /data-value=""[^>]*>\s*<span[^>]*>Each chart(?:&#x27;|')s saved range/);
  assert.match(markup, /<input[^>]*readOnly=""/);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*type="submit"/);
});

test("O18 renders the pending save without offering a second mutation", () => {
  const markup = render({ pending: true });
  assert.match(markup, /Saving…/);
  assert.match(markup, /<input[^>]*readOnly=""/);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*type="submit"/);
  assert.doesNotMatch(markup, /You need permission/);
});
