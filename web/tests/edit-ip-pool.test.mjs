// Verifies A68's controlled draft and permission rendering without invoking callbacks.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";

test("U18-A68 uses the current pool as a fallback and renders owner draft and permission", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { EditIpPool } from "./app/admin/network/edit-ip-pool";
        export { home, lab } from "./tests/fixtures/edit-ip-pool";
        export const render = props => renderToStaticMarkup(createElement(EditIpPool, props));
      `,
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, platform: "node", format: "cjs", jsx: "automatic", loader: { ".css": "empty" }, write: false,
  });
  const fixture = { exports: {} };
  compileFunction(bundle.outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render, home, lab } = fixture.exports;
  const fail = () => assert.fail("Rendering must not emit a callback");
  const callbacks = { onChange: fail, onSubmit: fail, onClose: fail };

  const current = render({ ...callbacks, pool: home, draft: {}, canSave: true });
  assert.match(current, /value="home-lan"/);
  assert.match(current, /value="10\.10\.40\.100"/);
  assert.match(current, /value="enp3s0"><span[^>]*>enp3s0<\/span>/);
  assert.match(current, /value="yes"><span[^>]*>Yes<\/span>/);
  assert.match(current, /<button type="submit"[^>]*data-variant="primary"/);
  assert.doesNotMatch(current, /aria-disabled|readonly/i);

  const rejected = render({
    ...callbacks, pool: lab, canSave: false, problem: "Pool changed during editing.",
    draft: { name: "research-annex", bindings: [{ node_id: lab.nodes[0].id, interface: "eth3" }] },
  });
  assert.match(rejected, /<input[^>]*readonly=""[^>]*value="research-annex"/i);
  assert.match(rejected, /value="172\.20\.1\.10"/);
  assert.match(rejected, /value="eth3"><span[^>]*>eth3<\/span>/);
  assert.match(rejected, /value="no"><span[^>]*>No<\/span>/);
  assert.match(rejected, /<button[^>]*role="combobox"[^>]* disabled=""/);
  assert.match(rejected, /<button(?=[^>]*type="submit")[^>]*aria-disabled="true"/);
  assert.match(rejected, /role="alert"[^>]*>.*Pool changed during editing\./);
  assert.doesNotMatch(rejected, /forge-1|enp3s0|home-lan/);
});
