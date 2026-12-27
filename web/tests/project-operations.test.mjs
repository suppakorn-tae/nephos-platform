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
const selected = value => ({ id: value.id, read: { kind: "ready", value } });

function render(props = {}) {
  return renderToStaticMarkup(createElement(OperationsView, {
    projectName: "Research", hasProject: true, list: ready([queued, failed]), canCancel: true,
    loadingMore: false, cancelPending: false,
    onRetryList: inert, onOpen: inert, onBack: inert, onCancelOperation: inert, onClose: inert,
    ...props,
  }));
}

test("uses supplied kind, target, state, progress, steps and failure reason", () => {
  const markup = render();
  assert.match(markup, /Project Research/);
  assert.match(markup, /Snapshot volume · disk-1[\s\S]*Queued[\s\S]*0 of 1 step complete/);
  assert.match(markup, new RegExp("Create backup · " + id + "[\\s\\S]*Failed[\\s\\S]*23.5%[\\s\\S]*Write backup[\\s\\S]*Destination full"));
  assert.match(markup, /Open an operation to see each step/);
  const alternate = render({ projectName: "Build", list: ready([{ ...queued,
    kind: "orb.move", target: { id, type: "orb", name: "worker-4" }, state: "running",
    progress_pct: 68, steps: [{ seq: 1, name: "Copy root disk", state: "running" }],
  }]) });
  assert.match(alternate, /Project Build[\s\S]*Move orb · worker-4[\s\S]*Running[\s\S]*68%[\s\S]*Copy root disk/);
  assert.doesNotMatch(alternate, /disk-1|Destination full/);
});

test("only a queued record with owner permission exposes Cancel", () => {
  const markup = render({ detail: selected(queued) });
  assert.match(markup, /Reserve snapshot space[\s\S]*Pending/);
  assert.match(markup, /Created[\s\S]*2026-12-26T10:00:00Z/);
  assert.match(markup, />Cancel<\/span>/);
  for (const props of [
    { canCancel: false, detail: selected(queued) },
    ...["running", "succeeded", "failed", "cancelled"].map(state => ({ detail: selected({ ...queued, state }) })),
  ]) {
    assert.doesNotMatch(render(props), />Cancel<\/span>/);
  }
  assert.match(render({ detail: selected({ ...queued, state: "cancelled" }) }), />Cancelled<\/span>/);
});

test("renders distinct loading, empty, missing-scope and retry states", () => {
  assert.match(render({ list: { kind: "loading" } }), /Loading project operations/);
  assert.match(render({ list: ready([]) }), /No operations for this project/);
  assert.match(render({ hasProject: false }), /Select a project to view its operations/);
  const failure = { title: "Operations unavailable.", instruction: "Try again.", requestId: "req-g23" };
  assert.match(render({ list: { kind: "failed", failure } }), /Operations unavailable[\s\S]*req-g23[\s\S]*Retry/);
});

test("completion counts observed Done steps and reports the target outcome", () => {
  const operation = { ...queued, kind: "orb.create", state: "succeeded",
    target: { id, type: "orb", name: "worker_4" }, steps: [
      { seq: 3, name: "Start Orb", state: "done" },
      { seq: 2, name: "Restore data", state: "skipped" },
      { seq: 1, name: "Reserve capacity", state: "done" },
    ] };
  const markup = render({ detail: selected(operation) });
  assert.match(markup, /Operation complete[\s\S]*Operation summary[\s\S]*Target[\s\S]*Create worker_4/);
  assert.match(markup, new RegExp(`Status[\\s\\S]*Succeeded[\\s\\S]*Steps completed</dt><dd>2 of 3[\\s\\S]*Operation ID[\\s\\S]*${id}`));
  assert.match(markup, /Operation steps[\s\S]*>1<.*Reserve capacity.*Done[\s\S]*>2<.*Restore data.*Skipped[\s\S]*>3<.*Start Orb.*Done/);
  assert.match(markup, /Finished[\s\S]*worker_4 was created successfully\.[\s\S]*Close[\s\S]*View operation/);

  const empty = render({ detail: selected({ ...queued, state: "succeeded", target: { id, type: "volume" }, steps: [] }) });
  assert.match(empty, /Steps completed<\/dt><dd>0 of 0/);
  assert.match(empty, /No steps recorded for this operation/);
  assert.match(empty, new RegExp(`Snapshot volume for ${id} completed successfully\\.`));
});

test("failed detail keeps the failed step and omits completion feedback", () => {
  const markup = render({ detail: selected(failed) });
  assert.match(markup, /Write backup[\s\S]*Failed[\s\S]*Destination full/);
  assert.doesNotMatch(markup, /Operation complete|Finished|View operation/);
});
