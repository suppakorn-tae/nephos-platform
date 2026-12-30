import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { referenceImage, alternateImage } from "./fixtures/custom-image.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/images-view.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
  loader: { ".css": "empty" }, packages: "external",
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  createRequire(import.meta.url), module, module.exports,
);
const { ImagesView } = module.exports;

function render(image, overrides = {}) {
  return renderToStaticMarkup(createElement(ImagesView, { owner: {
    releases: [], images: [image], draft: {}, operations: {}, notice: {}, busy: {},
    toggle: () => assert.fail("Rendering must never update the image"),
    ...overrides,
  } }));
}

test("A37 derives metadata and confirmed switch state from the admin image", () => {
  const disabled = render(referenceImage);
  assert.match(disabled, />720 MiB</);
  assert.match(disabled, />Disabled</);
  assert.match(disabled, /role="switch" aria-checked="false"[^>]*aria-label="Enabled lab-base 1.0"/);

  const enabled = render({ ...alternateImage, enabled: true });
  for (const value of ["Research appliance", "4.2", "936 MiB", "cedar", "Ready"]) {
    assert.ok(enabled.includes(`>${value}<`), value);
  }
  assert.match(enabled, /role="switch" aria-checked="true"[^>]*aria-label="Enabled Research appliance 4.2"/);
});

test("A37 blocks changes without a current list, ETag, or available original", () => {
  const disabledSwitch = /<button(?=[^>]*role="switch")(?=[^>]* disabled="")/;
  assert.match(render(referenceImage, { deniedRead: true }), disabledSwitch);
  assert.match(render({ ...referenceImage, etag: undefined }), disabledSwitch);
  assert.match(render({ ...referenceImage, original_available: false }), disabledSwitch);
  assert.match(render({ ...referenceImage, state: "copying" }), disabledSwitch);
});
