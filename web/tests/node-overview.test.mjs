// Exercises the A5 render boundary with changed and incomplete read results.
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
      export * from "./tests/fixtures/node-overview-data";
      const unexpected = () => { throw new Error("A5 invoked a callback during render"); };
      export function render(node, metrics, canRemove) {
        return renderToStaticMarkup(<NodeOverview node={node} onBack={unexpected} overview={{
          metrics, canRemove, window: referenceWindow, autoRefresh: true, refreshSeconds: 60,
          onRange: unexpected, onAutoRefresh: unexpected, onRefresh: unexpected, onTab: unexpected,
          onExpand: unexpected, onRemove: unexpected,
        }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, overviewNode, alternateNode, referenceMetrics, alternateMetrics } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("A5 renders authorized controls, allocations and all six charts from the reads", () => {
  const markup = render(overviewNode, referenceMetrics, true);
  assert.match(markup, /<h1 tabindex="-1">forge-1<\/h1>/i);
  assert.match(markup, /15 of 35\.25/);
  assert.match(markup, /25 of 64 GiB/);
  assert.match(markup, /37\.5 GiB free/);
  assert.match(markup, /3\.21 \/ 2\.84 \/ 2\.16/);
  assert.match(markup, /Remove node/);
  assert.equal([...markup.matchAll(/<figure/g)].length, 6);
  assert.equal([...markup.matchAll(/class="node-overview-trace"/g)].length, 11);
});

test("A5 handles changed permissions, missing samples and gaps without guessing", () => {
  const markup = render(alternateNode, alternateMetrics, false);
  assert.match(markup, /north-observability-compute/);
  assert.match(markup, /2\.3 of 7\.5/);
  assert.match(markup, /Unavailable · limit 16 GiB/);
  assert.match(markup, /<dt>Load average<\/dt><dd>Unavailable/);
  assert.doesNotMatch(markup, /Remove node|forge-1|37\.5 GiB free/);
  assert.equal([...markup.matchAll(/No samples in this range\./g)].length, 5);
  const cpuPath = markup.match(/class="node-overview-trace"[^>]* d="([^"]+)"/)?.[1];
  assert.match(cpuPath, /^M0,[\d.]+h0 L[\d.,]+ M[\d.,]+h0$/);

  const failure = render(alternateNode, { kind: "error" }, false);
  assert.match(failure, /role="alert"/);
  assert.match(failure, /Could not load node metrics/);
  assert.doesNotMatch(failure, /node-overview-trace/);
});
