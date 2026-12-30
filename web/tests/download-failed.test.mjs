// Verifies A28's rendered failure and access from owner-provided inputs.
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
const { DownloadFailed } = module.exports;

const inert = () => assert.fail("Rendering A28 cannot dispatch an action");

test("A28 renders observed copy progress, failed and skipped steps, and support identifiers", () => {
  const html = renderToStaticMarkup(createElement(DownloadFailed, {
    title: operation.target.name, destination: "forge-1", source: "Fedora Cloud",
    copied: { bytes: 470 * 1048576, totalBytes: 470 * 1048576 }, progressLabel: "Verification failed",
    operation: {
      ...alternateOperation, id: operation.id, target: operation.target,
      steps: operation.steps.map(step => ({
        ...step, state: ["done", "done", "failed", "skipped"][step.seq - 1],
      })),
    },
    onClose: inert, onRetryDownload: inert, onViewOperation: inert,
  }));
  assert.match(html, /Reserve space.*Done.*Download image.*Done.*Verify SHA-256.*Failed.*Enable for new Orbs.*Skipped/);
  assert.match(html, /<progress max="100" value="100" aria-label="Verification failed"/);
  for (const text of [operation.target.name, operation.id, "forge-1", "470 of 470 MiB",
    alternateOperation.error.request_id, "View operation", "Cancel", "Retry download"]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /aria-disabled="true"/);
});

test("A28 uses changed observations and keeps unavailable actions disabled", () => {
  const { request_id, ...error } = alternateOperation.error;
  const html = renderToStaticMarkup(createElement(DownloadFailed, {
    title: alternateOperation.target.name, destination: "Shared image library", source: "Alpine mirror",
    operation: { ...alternateOperation, error }, onClose: inert,
  }));
  for (const text of [alternateOperation.target.name, alternateOperation.id, "Shared image library", "Alpine mirror",
    "Check image length", error.detail]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /<progress|Request ID/);
  assert.ok(!html.includes(request_id));
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>View operation/);
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>Retry download/);
});
