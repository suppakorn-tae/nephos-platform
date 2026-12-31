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
      export * from "./tests/fixtures/node-down-data";
      const unexpected = () => { throw new Error("A6 invoked a callback during render"); };
      export function render(node, overview) {
        return renderToStaticMarkup(<NodeOverview node={node} onBack={unexpected} overview={{
          ...overview, onRange: unexpected, onAutoRefresh: unexpected, onRefresh: unexpected,
          onTab: unexpected, onExpand: unexpected, onRemove: unexpected,
        }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, downNode, downInput, alternateDownNode, alternateDownInput } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("A6 retains the selected range, allocations and all traces with a gap after every last sample", () => {
  const html = render(downNode, downInput);
  assert.match(html, /Down for 3 min/);
  assert.match(html, /stopped answering at <time[^>]*>14:08<\/time>/);
  assert.match(html, /Quorum holds with 2 of 3 control nodes/);
  assert.match(html, /If forge-2 is still down at <time[^>]*>14:13<\/time>, Strata makes atlas a stand-in/);
  assert.match(html, /aria-pressed="true"[^>]*>.*?1 hour/);
  assert.match(html, /12 of 23\.25/);
  assert.match(html, /18 of 48 GiB/);
  assert.match(html, /nvme-thin<\/dt><dd>—<\/dd><dd>Usage unavailable/);
  assert.match(html, /Load average<\/dt><dd>—<\/dd><dd>Live readings unavailable/);
  assert.match(html, /Remove node/);
  assert.equal([...html.matchAll(/<figure/g)].length, 6);
  const traces = [...html.matchAll(/class="node-overview-trace"[^>]* d="([^"]+)"/g)].map(([, path]) => path);
  assert.equal(traces.length, 11);
  for (const trace of traces) assert.match(trace, /^M0,.* L380,[\d.]+$/);
  assert.doesNotMatch(html, /<table| GiB free|node-overview-threshold/);
});

test("A6 follows different reads and access, and renders missing history and candidate timing explicitly", () => {
  const html = render(alternateDownNode, alternateDownInput);
  assert.match(html, /north-observability-compute/);
  assert.match(html, /Down for 13 min/);
  assert.match(html, /2\.3 of 7\.5/);
  assert.match(html, /Quorum is lost with 1 of 5 control nodes/);
  assert.match(html, /The voter set stays unchanged with reduced redundancy/);
  assert.match(html, /Node metric history unavailable/);
  assert.equal([...html.matchAll(/No samples in this range\./g)].length, 6);
  assert.doesNotMatch(html, /Remove node|atlas|Strata makes|node-overview-trace/);

  const noTiming = render({ ...downNode, stand_in_at: null }, downInput);
  assert.doesNotMatch(noTiming, /atlas|Strata makes/);
  const noObservation = render({ ...downNode, down_since: null }, { ...downInput, outage: undefined });
  assert.match(noObservation, /stopped answering\.<\/strong> Quorum status unavailable/);
  assert.doesNotMatch(noObservation, /Down for|stand-in/);

  const recovered = render({ ...downNode, health: "ready" }, downInput);
  assert.doesNotMatch(recovered, /stopped answering|Down for| GiB free/);
  assert.match(recovered, /<dt>Load average<\/dt><dd>Unavailable/);
  assert.equal([...recovered.matchAll(/class="node-overview-trace"/g)].length, 11);
});

test("A6 does not present readings as live when a recent sample exists", () => {
  const sample = { alignment_period_s: 30, series: [{ points: [[Date.parse(downInput.window.end) - 30000, 42]] }] };
  const html = render(downNode, { ...downInput, metrics: { kind: "ready", values: { memory: sample, load_1m: sample } } });
  assert.match(html, /Load average<\/dt><dd>—<\/dd><dd>Live readings unavailable/);
  assert.match(html, /18 of 48 GiB<\/dd><dd>Allocation retained/);
  assert.doesNotMatch(html, / GiB free/);
  assert.equal([...html.matchAll(/class="node-overview-trace"[^>]* d="M[^"]+"/g)].length, 2);
});
