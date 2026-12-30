// Verifies operation data, permission controls and completion in rendered markup.
import { URL } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { OperationsView } = await import("../app/project/operations/operations-view.tsx");
jsx.deregister();

const inert = () => assert.fail("Rendering G23 must not perform an action");
const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const queued = {
  id, kind: "volume.snapshot", state: "queued", target: { id, type: "volume", name: "disk-1" },
  progress_pct: null, steps: [{ seq: 1, name: "Reserve snapshot space", state: "pending" }],
  created_by: { kind: "account", name: "Mai" }, created_at: "2026-12-26T10:00:00Z",
};
const failed = {
  ...queued, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", kind: "backup.create", state: "failed",
  target: { id, type: "orb" }, progress_pct: 23.5,
  steps: [{ seq: 1, name: "Write backup", state: "failed", error: "Destination full" }],
};
const ready = items => ({ kind: "ready", value: { items, total_size: items.length } });

function render(props = {}) {
  return renderToStaticMarkup(createElement(OperationsView, {
    projectName: "Research", hasProject: true, list: ready([queued, failed]), canCancel: true,
    loadingMore: false, cancelPending: false,
    onRetryList: inert, onOpen: inert, onBack: inert, onCancelOperation: inert, onClose: inert,
    ...props,
  }));
}

test("filtered empty state offers history recovery and server count", () => {
  const markup = render({ stateFilter: "running", onStateFilter: inert, list: ready([]) });
  assert.match(markup, /State filter[\s\S]*data-value="running"[\s\S]*Running/);
  assert.match(markup, /Clear filter[\s\S]*Matching jobs[\s\S]*0[\s\S]*No active operations[\s\S]*Operation history/);
  assert.match(markup, /Clear the state filter to review completed and failed operations/);
  assert.match(render({ stateFilter: "", onStateFilter: inert, list: ready([]) }), /All states[\s\S]*No operations for this project/);
  assert.match(render({ stateFilter: "failed", onStateFilter: inert, list: { kind: "ready", value: { items: [failed], total_size: 9 } } }), /Matching jobs[\s\S]*9/);
});
