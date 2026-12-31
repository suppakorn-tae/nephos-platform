import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { NodeOverview } from "./app/admin/nodes/node-overview";
      import { referenceWindow } from "./tests/fixtures/node-overview-data";
      export * from "./tests/fixtures/node-workloads-data";
      const unexpected = () => { throw new Error("A75 invoked a callback during render"); };
      export function render(node, read, canRemove = false) {
        return renderToStaticMarkup(<NodeOverview node={node} onBack={unexpected} overview={{
          metrics: { kind: "deferred" }, canRemove, window: referenceWindow, autoRefresh: false, refreshSeconds: 60,
          onRange: unexpected, onAutoRefresh: unexpected, onRefresh: unexpected, onTab: unexpected,
          onExpand: unexpected, onRemove: unexpected, workloads: { read, onRead: unexpected, onOverview: unexpected },
        }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceWorkloadNode, referenceWorkloads, alternateWorkloadNode, alternateWorkloads } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("A75 renders the selected node, page count, allocations and workload rows", () => {
  const markup = render(referenceWorkloadNode, { kind: "ready", page: referenceWorkloads }, true);
  assert.match(markup, /aria-current="page">Workloads/);
  assert.match(markup, /Workloads \(9\)/);
  assert.match(markup, /15 vCPU allocated · 25 GiB RAM allocated/);
  assert.match(markup, /Remove node/);
  assert.doesNotMatch(markup, /Next page|Auto-refresh|<figure/);
  assert.equal([...markup.matchAll(/scope="row"/g)].length, 9);
  assert.match(markup, /worker-1.*Stopped/);
});

test("A75 keeps paged allocations independent from visible rows and shows live state as unknown for an unreachable node", () => {
  const markup = render(alternateWorkloadNode, { kind: "ready", page: alternateWorkloads });
  assert.match(markup, /Workloads \(2\)/);
  assert.match(markup, /2\.3 vCPU allocated · RAM allocation unavailable/);
  assert.match(markup, /telemetry-pipeline.*Observability.*Unknown.*1\.234.*1\.5 GiB/);
  assert.equal([...markup.matchAll(/scope="row"/g)].length, 1);
  assert.match(markup, /Next page/);
  assert.doesNotMatch(markup, />Stopped<|Remove node|forge-1/);
});

test("A75 announces loading and failed reads once and gates retry on the result", () => {
  const loading = render(referenceWorkloadNode, { kind: "loading", expectedRows: 3 });
  assert.equal([...loading.matchAll(/role="status"/g)].length, 1);
  assert.equal([...loading.matchAll(/class="node-workloads-placeholder"/g)].length, 18);
  const denied = render(referenceWorkloadNode, { kind: "denied", problem: { request_id: "fixture-denied" } });
  assert.equal([...denied.matchAll(/role="alert"/g)].length, 1);
  assert.match(denied, /permission.*fixture-denied/);
  assert.doesNotMatch(denied, /Retry|role="table"/);
  const error = render(referenceWorkloadNode, { kind: "error" });
  assert.match(error, /Retry/);
  const empty = render(referenceWorkloadNode, { kind: "ready", page: { items: [], total_size: 0 } });
  assert.match(empty, /role="status">No workloads on this node/);
});
