import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/admin/nodes/removal-blocked.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", packages: "external",
  loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { RemovalBlocked } = module.exports;
const unexpected = () => assert.fail("Rendering A44 must not dispatch an action");

test("A44 renders the supplied refusal with a permitted recovery action", () => {
  const markup = renderToStaticMarkup(createElement(RemovalBlocked, {
    state: { node: { id: "first", name: "larch" }, controlStatus: "Membership change in progress",
      problem: { title: "Membership change in progress", detail: "Wait for the membership change to commit." } },
    onClose: unexpected, onBackToNodeDetails: unexpected,
  }));
  assert.match(markup, /<h2[^>]*tabindex="-1">Removal blocked<\/h2>/);
  assert.match(markup, /<dt>Node<\/dt><dd><strong>larch<\/strong>/);
  assert.match(markup, /<dt>Control status<\/dt><dd>Membership change in progress<\/dd>/);
  assert.match(markup, /role="alert".*Wait for the membership change to commit\./);
  assert.match(markup, /data-variant="primary".*Back to node details/);
  assert.doesNotMatch(markup, /Request ID/);
});

test("A44 retains dismissal when status and recovery are unavailable", () => {
  const markup = renderToStaticMarkup(createElement(RemovalBlocked, {
    state: { node: { id: "second", name: "aspen" }, problem: { title: "Quorum unavailable", request_id: "req-quorum" } },
    onClose: unexpected,
  }));
  assert.match(markup, /<dt>Node<\/dt><dd><strong>aspen<\/strong>/);
  assert.match(markup, /<dt>Control status<\/dt><dd>Unknown<\/dd>/);
  assert.match(markup, /role="alert".*Quorum unavailable.*Request ID <code>req-quorum<\/code>/);
  assert.match(markup, /<span class="button-label">Close<\/span>/);
  assert.doesNotMatch(markup, /Back to node details|Membership change/);
});
