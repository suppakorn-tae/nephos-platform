// Verifies that A67 renders the supplied pool identity and permitted commands.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";
import { alternatePool, labPool } from "./fixtures/ip-pool-actions.mjs";

test("U18-A67 renders only supplied commands and keeps busy controls unavailable", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { IpPoolActions } from "./app/admin/network/ip-pool-actions";
        export const render = props => renderToStaticMarkup(createElement(IpPoolActions, props));
      `,
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false,
  });
  const fixture = { exports: {} };
  compileFunction(bundle.outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render } = fixture.exports;
  const open = () => assert.fail("Rendering must never emit a command");
  const full = render({ pool: labPool, permitted: { "edit-pool": open, "default-pool": open, "delete-pool": open } });
  const buttons = html => [...html.matchAll(/<button\b[^>]*>/g)].map(([button]) => button);
  assert.deepEqual(buttons(full).map(button => button.match(/aria-label="([^"]+)"/)[1]), [
    "Edit pool lab-net", "Make lab-net the default pool", "Delete pool lab-net",
  ]);
  for (const button of buttons(full)) assert.match(button, /aria-haspopup="dialog"/);

  const limited = render({ pool: alternatePool, permitted: { "edit-pool": open }, busy: true });
  assert.equal(buttons(limited).length, 1);
  assert.match(buttons(limited)[0], /aria-label="Edit pool research-annex"/);
  assert.match(buttons(limited)[0], /aria-disabled="true"/);
  assert.deepEqual(buttons(render({ pool: alternatePool, permitted: {} })), []);
});
