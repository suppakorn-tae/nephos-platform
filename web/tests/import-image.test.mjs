import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { destinations, forge } from "./fixtures/enable-image.mjs";
import { alternateDraft, nas, operation, referenceDraft } from "./fixtures/import-image.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/import-image.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
  loader: { ".css": "empty" }, packages: "external",
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  createRequire(import.meta.url), module, module.exports,
);
const { ImportImage } = module.exports;

function render(overrides = {}) {
  const inert = () => assert.fail("Rendering must never emit an action");
  return renderToStaticMarkup(createElement(ImportImage, {
    draft: referenceDraft, permitted: true, pending: false, valid: true,
    destinations: available(destinations),
    onDraftChange: inert, onImport: inert, onClose: inert, ...overrides,
  }));
}

function available(items) {
  return { kind: "ready", result: { items, total_size: items.length } };
}

test("A30 displays the source, metadata, storage, guidance and actions from its inputs", () => {
  const html = render();
  for (const label of ["Import from URL", "Source URL", "Image name", "Family", "Version", "Default user (optional)",
    "Store the original on", "Custom image", "Cancel", referenceDraft.source_url, "forge-1 has 318 GiB free"]) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /value="auto"><span[^>]*>Automatic/);
  const offline = destinations.find(item => item.node?.name === "atlas");
  assert.match(render({ draft: { ...referenceDraft, destination: offline.node.id } }), /data-selected-disabled="true"[^>]*><span[^>]*>atlas · Offline/);
  assert.match(html, /type="submit" class=/);
});

test("A30 reflects changed destinations, preserved draft, rejection and lost permission", () => {
  const html = render({
    draft: alternateDraft, destinations: available([nas]), permitted: false,
    fieldErrors: { name: ["Choose another name."] },
  });
  for (const label of [alternateDraft.source_url, alternateDraft.name, "82 GiB", "Choose another name.",
    "Only administrators can import images."]) assert.ok(html.includes(label), label);
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /value="nas"><span[^>]*>Shared image library/);
  assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
});

test("A30 keeps submission disabled during tracking and with unavailable storage", () => {
  const pending = render({ pending: true, operationId: operation.id, operation: { ...operation, progress_pct: 0 } });
  assert.match(pending, /Image import progress · 0%/);
  assert.ok(pending.includes(operation.id));
  assert.match(pending, /<button(?=[^>]*type="submit")(?=[^>]*aria-busy="true")(?=[^>]*aria-disabled="true")/);
  assert.ok(render({ valid: false, destinations: available([]) }).includes("No image destinations are available."));
  assert.match(render({ draft: { ...referenceDraft, destination: forge.id } }), new RegExp(`data-value="${forge.id}"><span[^>]*>forge-1`));
});
