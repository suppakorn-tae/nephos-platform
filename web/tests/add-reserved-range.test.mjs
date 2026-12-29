// Verifies the A64 form renders its typed inputs and owner-provided action state.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";
import { alternateDraft, referenceDraft } from "./fixtures/reserved-ranges.mjs";

test("A64 renders supplied drafts and gates submission on owner readiness", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { AddReservedRange } from "./app/admin/network/add-reserved-range";
        export const render = props => renderToStaticMarkup(createElement(AddReservedRange, props));
      `,
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false,
  });
  const fixture = { exports: {} };
  compileFunction(bundle.outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render } = fixture.exports;

  const ready = render({ draft: referenceDraft, ready: true, busy: false });
  assert.ok(ready.includes(`value="${referenceDraft.cidr}"`));
  assert.ok(ready.includes(`value="${referenceDraft.label}"`));
  const submitButton = /<button\b[^>]*type="submit"[^>]*>/;
  assert.doesNotMatch(ready.match(submitButton)[0], /aria-disabled/);

  const blocked = render({ draft: alternateDraft, ready: false, busy: false, problem: "Access check failed." });
  assert.ok(blocked.includes(`value="${alternateDraft.cidr}"`));
  assert.ok(blocked.includes(`value="${alternateDraft.label}"`));
  assert.ok(!blocked.includes(referenceDraft.cidr));
  assert.match(blocked.match(submitButton)[0], /aria-disabled="true"/);
  assert.match(blocked, /role="alert">Access check failed/);
  assert.match(blocked, />Retry</);
});
