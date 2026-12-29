import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cedar, changedRelease, debian, destinations } from "./fixtures/enable-image.mjs";

const require = createRequire(import.meta.url);
const bundle = await build({
  entryPoints: ["app/admin/images/enable-image.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
  loader: { ".css": "empty" }, packages: "external",
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, module, module.exports);
const { EnableImage } = module.exports;

function render(overrides = {}) {
  const inert = () => assert.fail("Rendering A25 cannot emit an action");
  return renderToStaticMarkup(createElement(EnableImage, {
    release: debian, sourceHost: "cloud.debian.example", defaultUser: debian.default_user,
    destinations: { kind: "ready", result: { items: destinations, total_size: destinations.length } },
    destination: "auto", permitted: true, pending: false,
    onDestinationChange: inert, onEnable: inert, onClose: inert, ...overrides,
  }));
}

test("A25 renders release information, automatic placement and drawer controls from props", () => {
  const html = render();
  for (const text of ["Enable Debian 13", "cloud.debian.example", "402 MiB", "Store the original on",
    "forge-1 has the most free space", "318 GiB", "Before the image becomes available", "Cancel"]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /<dt>Default user<\/dt><dd>debian<\/dd>/);
  assert.match(html, /aria-label="Store the original on: Automatic"/);
  assert.match(html, /disabled=""[^>]*><span>atlas<\/span><span>Offline<\/span>/);
  assert.match(html, /aria-label="Close"/);
});

test("A25 reflects changed metadata, preserved draft and lost permission", () => {
  const html = render({
    release: changedRelease, sourceHost: "alpine.example", defaultUser: changedRelease.default_user, destination: cedar.id,
    permitted: false, error: "Only administrators can enable images.",
  });
  for (const text of ["Enable Alpine Linux 3.25", "arm64", "71 MiB", "Not supported", "alpine.example",
    "<dd>alpine-ci</dd>", "122 GiB", "Only administrators can enable images."]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /aria-label="Store the original on: cedar"[^>]*disabled=""/);
  const selected = html.match(/<input[^>]*checked=""[^>]*>/)?.[0];
  assert.ok(selected?.includes(`value="${cedar.id}"`));
  assert.doesNotMatch(html, />Enable<\/span>/);
  assert.match(html, />Cancel<\/span>/);
});

test("A25 shows unavailable when the catalog omits the default user or reports null", () => {
  for (const defaultUser of [undefined, null]) {
    assert.match(render({ defaultUser }), /<dt>Default user<\/dt><dd>Unavailable<\/dd>/);
  }
});

test("A26 identifies an unavailable draft and blocks enabling until a valid destination is picked", () => {
  const html = render({ destination: "removed-node" });
  assert.match(html, /aria-label="Store the original on: Selected destination unavailable"/);
  assert.doesNotMatch(html, /checked=""/);
  assert.match(html, /<button[^>]*disabled=""[^>]*data-variant="primary"[^>]*><span[^>]*>Enable<\/span>/);
});
