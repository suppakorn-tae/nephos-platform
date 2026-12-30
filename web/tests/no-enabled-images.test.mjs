// Verifies the C49 markup and owner-provided inputs without a browser.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/project/images/no-enabled-images.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", packages: "external",
  loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { NoEnabledImages } = module.exports;

const unexpected = () => assert.fail("Rendering C49 must not dispatch an action");
const render = props => renderToStaticMarkup(createElement(NoEnabledImages, {
  projectName: "ml", images: { total_size: 0, items: [] }, filter: "", sort: "descending",
  visibleColumns: ["versions", "defaultUser", "cachedOn", "orbs"],
  onRefresh: unexpected, onFilter: unexpected, onSort: unexpected, onColumnChange: unexpected,
  onBackToOrbs: unexpected, ...props,
}));
const headers = markup => markup.match(/<thead[^>]*>.*?<\/thead>/)[0];

test("C49 renders the empty image catalog and its shared controls", () => {
  const markup = render();
  assert.match(markup, /<h1 tabindex="-1">.*Images<\/h1>/);
  assert.match(markup, /<h2[^>]*>Images <span>\(0\)<\/span><\/h2>/);
  assert.match(markup, /<button[^>]*aria-label="Refresh images"/);
  assert.match(markup, /<label[^>]*data-slot="label"[^>]*>.*Filter images.*<input[^>]*data-slot="input"[^>]*type="search"/);
  assert.match(markup, /<button(?=[^>]*data-slot="popover-trigger")(?=[^>]*aria-label="Choose columns")/);
  assert.match(markup, /<button[^>]*class="dashboard-button c49-link"[^>]*><span[^>]*>Orb<\/span>/);
  assert.match(headers(markup), /aria-sort="descending".*Image.*↓.*Versions.*Default user.*Cached on.*Orbs in <span[^>]*>ml<\/span>/);
  assert.equal(markup.match(/role="checkbox" aria-checked="true"/g)?.length, 4);
  assert.match(markup, /class="read-state-icon" aria-hidden="true".*class="read-state-title">No enabled images<\/p><p role="status">Ask an administrator to enable a version in Administration → Images, or import a custom image\./);
  assert.doesNotMatch(markup, /Rows per page/);
});

test("C49 renders alternate project, filter, sorting, columns and exit availability", () => {
  const markup = render({ projectName: "edge-observability", filter: "alpine", sort: "ascending",
    visibleColumns: ["orbs"], onBackToOrbs: undefined });
  assert.match(markup, /<nav aria-label="Breadcrumb"><span>edge-observability<\/span>.*<span>Orb<\/span>/);
  assert.doesNotMatch(markup, /class="dashboard-button c49-link"/);
  assert.match(markup, /<input[^>]*type="search"[^>]*value="alpine"/);
  const header = headers(markup);
  assert.match(header, /aria-sort="ascending".*Image.*↑.*Orbs in <span[^>]*>edge-observability<\/span>/);
  assert.doesNotMatch(header, /Versions|Default user|Cached on/);
  assert.equal(markup.match(/role="checkbox" aria-checked="false"/g)?.length, 3);
});
