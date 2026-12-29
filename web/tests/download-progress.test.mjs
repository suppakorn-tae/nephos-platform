// Verifies the A27 drawer’s rendering from typed owner inputs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alternateOperation, operation } from "./fixtures/download-progress.mjs";

const { outputFiles } = await build({
  entryPoints: ["app/admin/images/download-progress.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
  loader: { ".css": "empty" }, packages: "external",
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { DownloadProgress } = module.exports;

function render(state, overrides) {
  const inert = () => assert.fail("Rendering A27 cannot dispatch an action");
  return renderToStaticMarkup(createElement(DownloadProgress, {
    title: "Fedora Cloud 43", source: "Fedora Cloud", destination: "forge-1",
    state, onClose: inert, onViewOperation: inert, ...overrides,
  }));
}

test("A27 follows observed steps in sequence and displays the owner's progress", () => {
  const html = render({ kind: "observed", operation, copied: { bytes: 291 * 1048576, totalBytes: 470 * 1048576 } });
  for (const label of ["Fedora Cloud 43", "forge-1", "Copying 62%", 'value="62"', "291 of 470 MiB",
    "Operation ID", operation.id, "View operation", "Close", 'aria-current="step"']) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /Reserve space.*Done.*Download image.*Running.*Verify SHA-256.*Waiting.*Enable for new Orbs.*Waiting/);
  const percentOnly = render({ kind: "observed", operation });
  assert.match(percentOnly, /Progress 62%/);
  assert.doesNotMatch(percentOnly, /MiB/);
});

test("A27 keeps unknown progress indeterminate and does not invent an operation", () => {
  const html = render({ kind: "pending" });
  assert.match(html, /Requesting download/);
  assert.match(html, /<progress max="100" aria-label="Download progress">/);
  assert.doesNotMatch(html, /View operation|Operation ID|Operation steps/);
});

test("A27 uses changed inputs and honors operation access on failure", () => {
  const html = render({ kind: "observed", operation: alternateOperation }, {
    title: alternateOperation.target.name, destination: "Shared image library", source: "Alpine mirror",
    onViewOperation: undefined,
  });
  for (const label of ["Alpine Linux 3.25", "Shared image library", "Alpine mirror", "Download failed",
    "Check image length", alternateOperation.id, "req-image-length", alternateOperation.error.detail]) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>View operation/);
  const { request_id, ...error } = alternateOperation.error;
  assert.doesNotMatch(render({ kind: "observed", operation: { ...alternateOperation, error } }), new RegExp(request_id));
  assert.doesNotMatch(render({ kind: "unavailable", message: "Operation access is unavailable." }), /View operation|forge-1/);
});
