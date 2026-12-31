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
      import { detailText } from "./tests/fixtures/node-activity-data";
      export * from "./tests/fixtures/node-activity-data";
      const unexpected = () => { throw new Error("A77 invoked an action during render"); };
      export function render(node, read, options = {}) {
        const { canRemove = false, storage, workloads, ...activityOptions } = options;
        return renderToStaticMarkup(<NodeOverview node={node} onBack={unexpected} overview={{
          metrics: { kind: "deferred" }, canRemove, window: { ...referenceWindow, timeZone: "+07:00" },
          autoRefresh: false, refreshSeconds: 60, onRange: unexpected, onAutoRefresh: unexpected,
          onRefresh: unexpected, onTab: unexpected, onExpand: unexpected, onRemove: unexpected,
          activity: { read, detailText, onOverview: unexpected, onRead: unexpected, ...activityOptions },
          storage, workloads,
        }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceActivityNode, alternateActivityNode, referenceActivity, alternateActivity, referenceQuery } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const ready = page => ({ kind: "ready", page });

test("A77 renders node-scoped audit rows in contract order and follows the node inputs", () => {
  const reference = render(referenceActivityNode, ready(referenceActivity), {
    canRemove: true, query: referenceQuery, rangeLabel: "Last 7 days",
  });
  assert.match(reference, /aria-current="page">Activity/);
  assert.match(reference, /Audit events for forge-1 · Last 7 days · Newest first/);
  assert.match(reference, /Time \(UTC\+7\).*18 Dec, 18:12.*Admin.*CPU ratio changed.*1× → 1.5× \(inherited\).*Node joined/);
  assert.equal([...reference.matchAll(/dateTime=/g)].length, 6);
  assert.match(reference, /Remove node/);
  assert.doesNotMatch(reference, /Next page|CPU utilization/);
  const alternate = render(alternateActivityNode, ready(alternateActivity));
  assert.match(alternate, /north-observability-compute.*22 Nov, 13:34.*Mira.*Provisioning note added.*—.*Next page/);
  assert.doesNotMatch(alternate, /Remove node|CPU ratio changed|Leadership changed/);
  assert.doesNotMatch(render(alternateActivityNode, ready(alternateActivity), { onRead: undefined }), /Next page/);
});

test("A77 announces loading and empty results once and gates recovery on read state", () => {
  const loading = render(referenceActivityNode, { kind: "loading", expectedRows: 6 });
  assert.equal([...loading.matchAll(/role="status"/g)].length, 1);
  assert.equal([...loading.matchAll(/class="node-activity-placeholder"/g)].length, 24);
  const problem = { request_id: "audit-request" };
  assert.match(render(referenceActivityNode, { kind: "error", problem }), /role="alert".*audit-request.*Retry/);
  const denied = render(referenceActivityNode, { kind: "denied", problem });
  assert.match(denied, /role="alert".*permission.*audit-request/);
  assert.doesNotMatch(denied, />Retry</);
  const empty = ready({ total_size: 0, items: [] });
  assert.match(render(referenceActivityNode, empty), /role="status">No audit events for this node/);
  assert.match(render(referenceActivityNode, empty, { query: referenceQuery }), /role="status">No audit events match this view/);
});

test("A77 yields to both existing sibling mounts", () => {
  const read = { kind: "loading", expectedRows: 1 };
  const storage = { pools: { read }, volumes: { read }, onOverview() {} };
  const workloads = { read, onOverview() {} };
  const stored = render(referenceActivityNode, read, { storage });
  assert.match(stored, /aria-current="page">Storage/);
  assert.doesNotMatch(stored, /Node activity/);
  const working = render(referenceActivityNode, read, { workloads, storage });
  assert.match(working, /aria-current="page">Workloads/);
  assert.doesNotMatch(working, /Node activity|Storage pools/);
});
