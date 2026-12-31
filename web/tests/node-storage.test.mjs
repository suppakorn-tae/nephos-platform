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
      export * from "./tests/fixtures/node-storage-data";
      const unexpected = () => { throw new Error("A76 invoked a callback during render"); };
      export function render(node, pools, volumes, canRemove = false, onRead = unexpected) {
        return renderToStaticMarkup(<NodeOverview node={node} onBack={unexpected} overview={{
          metrics: { kind: "deferred" }, canRemove, window: referenceWindow, autoRefresh: false, refreshSeconds: 60,
          onRange: unexpected, onAutoRefresh: unexpected, onRefresh: unexpected, onTab: unexpected,
          onExpand: unexpected, onRemove: unexpected,
          storage: { pools: { read: pools, onRead }, volumes: { read: volumes, onRead }, onOverview: unexpected },
        }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});

const { render, referenceStorageNode, referencePools, referenceVolumes, alternateStorageNode, alternatePools, alternateVolumes } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const ready = page => ({ kind: "ready", page });

test("A76 renders pool capacity and scoped volumes including detached volumes", () => {
  const markup = render(referenceStorageNode, ready(referencePools), ready(referenceVolumes), true);
  assert.match(markup, /aria-current="page">Storage/);
  assert.match(markup, /Storage pools \(1\).*1\.24 \/ 2 TiB · 62%.*2\.6 \/ 4 TiB.*2× inherited.*80% \/ 90%.*Healthy/);
  assert.match(markup, /Volumes \(12\).*Showing 1–6 of 12/);
  assert.match(markup, /scope="row">archive.*512 GiB.*Detached/);
  assert.match(markup, /scope="row">db-2-data.*1024 GiB.*Attached/);
  assert.equal([...markup.matchAll(/scope="row"/g)].length, 7);
  assert.match(markup, /Remove node.*Next page/);
  assert.doesNotMatch(markup, /Auto-refresh|<figure/);
});

test("A76 follows alternate values, node health and callback availability", () => {
  const markup = render({ ...alternateStorageNode, health: "unreachable" }, ready(alternatePools), ready(alternateVolumes), false, null);
  assert.match(markup, /north-observability-compute/);
  assert.match(markup, /bulk-ssd.*— \/ 100 GiB.*140 \/ 150 GiB.*1\.5×.*85% \/ 95%.*Unknown/);
  assert.match(markup, /telemetry-cache.*Observability.*77 GiB.*Detached/);
  assert.doesNotMatch(markup, /88 GiB|88%|Next page|Remove node|forge-1/);
});

test("A76 announces independent reads once and only offers safe recovery", () => {
  const loading = render(referenceStorageNode, { kind: "loading", expectedRows: 1 }, { kind: "loading", expectedRows: 2 });
  assert.equal([...loading.matchAll(/role="status"/g)].length, 2);
  assert.equal([...loading.matchAll(/class="node-storage-placeholder"/g)].length, 19);
  const failed = { kind: "error", problem: { request_id: "pool-failure" } };
  const denied = { kind: "denied", problem: { request_id: "volume-denied" } };
  const markup = render(referenceStorageNode, failed, denied);
  assert.equal([...markup.matchAll(/role="alert"/g)].length, 2);
  assert.equal([...markup.matchAll(/>Retry</g)].length, 1);
  assert.match(markup, /pool-failure.*permission.*volume-denied/);
  const empty = render(referenceStorageNode, ready({ total_size: 0, items: [] }), ready({ total_size: 5, items: [] }));
  assert.match(empty, /No storage pools on this node.*No volumes on this page/);
});
