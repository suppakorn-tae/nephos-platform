import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/admin/nodes/remove-node.tsx"], bundle: true, jsx: "automatic", platform: "node",
  format: "cjs", packages: "external", loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { RemoveNode } = module.exports;
const unexpected = () => assert.fail("Rendering A7 must not dispatch an action");

function render(overrides = {}) {
  return renderToStaticMarkup(createElement(RemoveNode, {
    node: { id: "node-first", name: "larch", etag: '"revision-7"' },
    clusterName: "testing", orbCount: 2, canRemove: true,
    onConfirm: unexpected, onCancel: unexpected, trigger: createRef(), fallback: createRef(), ...overrides,
  }));
}

test("A7 renders the supplied node and impact with confirmation initially disabled", () => {
  const markup = render();
  assert.match(markup, /Remove larch from testing\?/);
  assert.match(markup, /Its certificate is revoked.*Its 2 Orbs and their disks/);
  assert.match(markup, /Type larch to confirm.*placeholder="Enter the node name"/);
  assert.match(markup, /<button aria-disabled="true"[^>]+data-variant="destructive"/);
  assert.doesNotMatch(render({ orbCount: 0 }), /Its \d Orbs?/);
  assert.match(render({ node: { id: "node-second", name: "aspen" } }), /<input[^>]+disabled/);
});

test("A7 renders typed failures with request IDs and owner-supplied recovery", () => {
  const problem = { title: "Cluster membership changed", detail: "Read the current membership.", request_id: "req-7" };
  const blocked = render({ failure: { kind: "blocked", problem } });
  assert.match(blocked, /role="alert".*Removal blocked.*Read the current membership.*Request ID <code>req-7<\/code>/);
  assert.doesNotMatch(blocked, />Retry</);
  const unavailable = render({ canRemove: false, failure: { kind: "missing-serving-interface", problem, onRetry: unexpected } });
  assert.match(unavailable, /role="alert".*Serving interface unavailable/);
  assert.match(unavailable, /<button aria-disabled="true"[^>]*><span class="button-label">Retry<\/span>/);
});
