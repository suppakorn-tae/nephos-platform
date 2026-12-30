import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/admin/network/network-editor.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", packages: "external",
  loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { NetworkEditor } = module.exports;
const unexpected = () => assert.fail("Rendering must not dispatch a callback");

function render(pool, allocation, kind = "delete-pool") {
  return renderToStaticMarkup(createElement(NetworkEditor, {
    editor: { target: { kind, id: pool.id }, detail: { kind, pool }, poolInUse: allocation && { allocation } },
    busy: false, close: unexpected, submit: unexpected, retryDetail: unexpected, backToIpPools: unexpected,
  }));
}

const pool = { id: "pool-id", name: "annex", in_use: 2, is_default: true, etag: '"v1"', nodes: [], bindings: [] };

test("A69 lays out the supplied allocation and omits the destructive submit", () => {
  const markup = render(pool, { address: "172.30.1.6", orbName: "runner" });
  assert.match(markup, /<h2[^>]*tabindex="-1">Pool in use<\/h2>/);
  assert.match(markup, /<dt>Pool<\/dt><dd><strong>annex<\/strong>/);
  assert.match(markup, /<dt>Address<\/dt><dd><code>172\.30\.1\.6<\/code>/);
  assert.match(markup, /<dt>Used by<\/dt><dd>runner<\/dd>/);
  assert.match(markup, /role="alert".*choose another default/);
  assert.match(markup, /Address allocation.*Pool · annex.*172\.30\.1\.6.*Assigned to.*runner/);
  assert.match(markup, /data-variant="primary".*Back to IP pools/);
  assert.doesNotMatch(markup, /type="submit"/);
});

test("A69 handles absent allocation details and leaves other pool actions available", () => {
  const markup = render({ ...pool, is_default: false });
  assert.match(markup, /Release all addresses in the pool before deleting it/);
  assert.equal(markup.match(/<dd>Unavailable<\/dd>/g)?.length, 2);
  assert.doesNotMatch(markup, /Address allocation|choose another default|type="submit"/);
  assert.match(render({ ...pool, is_default: false, in_use: 0 }), /type="submit".*Delete pool/);
  assert.match(render(pool, undefined, "edit-pool"), /Edit IP pool/);
});
