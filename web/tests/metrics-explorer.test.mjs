// U37-O1 renders independently supplied query and panel states without emitting an action.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/project/monitoring/metrics-explorer.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { MetricsExplorer } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering emitted an action");
const query = { metric: "pool.space", start: "2026-12-11T11:51:00Z", end: "2026-12-11T12:51:00Z" };
const data = {
  query, title: "Pool space", unit: "GiB", alignmentSeconds: 60,
  series: [{ id: "pool-jade", label: "Jade", points: [[Date.parse(query.start), 143.5]], stats: { last: 143.5, mean: null } }],
};

function render(overrides) {
  return renderToStaticMarkup(createElement(MetricsExplorer, {
    scope: { kind: "project", id: "quartz", label: "Quartz" }, timeZone: "UTC",
    query, range: "1h", chartType: "line", threshold: "", autoRefresh: false, refreshLabel: "1 min",
    filters: [], metrics: [{ value: query.metric, label: "Pool space" }], groups: [],
    alignments: [{ value: 60, label: "1 minute" }], hiddenSeries: [],
    chart: { kind: "ready", data }, series: { kind: "ready", data }, view: "builder",
    queryEditor: { draft: "", dirty: false, canRun: false },
    permissions: { saveDashboard: true, createAlert: true },
    onAction: unexpected, onViewChange: unexpected, onDraftChange: unexpected, onQueryChange: unexpected,
    onRangeChange: unexpected, onChartTypeChange: unexpected, onThresholdChange: unexpected,
    onAutoRefreshChange: unexpected, onSeriesVisibilityChange: unexpected,
    ...overrides,
  }));
}

test("O1 renders changes to the metric data alongside an independently failed chart", () => {
  const markup = render({
    chart: { kind: "error", instruction: "Timed out.", requestId: "retry-pool" },
    series: { kind: "ready", data },
    permissions: { saveDashboard: false, createAlert: false },
  });
  assert.match(markup, /project = Quartz/);
  assert.match(markup, /Timed out\./);
  assert.match(markup, /retry-pool/);
  assert.match(markup, /143\.5 GiB/);
  assert.match(markup, /Unknown/);
  assert.match(markup, /<button(?=[^>]*title="You need permission to save dashboards\.")(?=[^>]*aria-disabled="true")/);
});

test("O1 shows an authorized empty window and an independently refreshing table", () => {
  const markup = render({
    chart: { kind: "ready", data: { ...data, series: [] } },
    series: { kind: "stale", data },
  });
  assert.match(markup, /No data for this range/);
  assert.match(markup, /Showing previous results/);
  assert.match(markup, /143\.5 GiB/);
});
