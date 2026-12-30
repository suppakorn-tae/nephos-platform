// Verifies A36 renders observed errors and blocks submissions until they clear.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alternateValidation, referenceValidation } from "./fixtures/import-validation.mjs";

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

function render(observation) {
  const inert = () => assert.fail("Rendering must not emit an action");
  return renderToStaticMarkup(createElement(ImportImage, {
    ...observation, pending: false, onDraftChange: inert, onImport: inert, onClose: inert,
  }));
}

const blocked = /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/;

test("A36 keeps rejected values and associates each error with its field", () => {
  const html = render(referenceValidation);
  for (const [field, messages] of Object.entries(referenceValidation.fieldErrors)) {
    const control = html.match(new RegExp(`<input[^>]+name="${field}"[^>]*>`))?.[0];
    assert.ok(control, field);
    assert.ok(control.includes(`value="${referenceValidation.draft[field]}"`));
    assert.match(control, /aria-invalid="true"/);
    const errorId = control.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(html.includes(`id="${errorId}" class="validation-message">${messages[0]}`));
  }
  assert.match(html, blocked);
});

test("A36 uses changed observations, blocks a valid-looking rejected draft and respects permission", () => {
  const html = render(alternateValidation);
  assert.ok(html.includes(alternateValidation.draft.source_url));
  assert.ok(html.includes("Shared image library · 82 GiB free"));
  assert.ok(html.includes(alternateValidation.fieldErrors.name[0]));
  assert.match(html, blocked);

  const corrected = { ...alternateValidation, fieldErrors: { name: [] } };
  assert.doesNotMatch(render(corrected), blocked);
  const denied = render({ ...corrected, permitted: false });
  assert.match(denied, /Only administrators can import images/);
  assert.match(denied, /<fieldset disabled=""/);
  assert.match(denied, blocked);
});
