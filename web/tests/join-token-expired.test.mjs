// Checks A42 presentation against different targets and permissions.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("A42 renders only safe enrollment details and offers permitted recovery", async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../app/admin/nodes/join-token-expired.tsx", import.meta.url))],
    bundle: true, platform: "node", format: "cjs", jsx: "automatic", write: false,
    packages: "external", loader: { ".css": "empty" },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(
    createRequire(import.meta.url), module, module.exports,
  );
  const { JoinTokenExpired } = module.exports;
  const idle = () => assert.fail("Rendering A42 cannot call an action");
  const render = (target, canReturn) => renderToStaticMarkup(createElement(JoinTokenExpired, {
    target, canReturn, onBack: idle, onClose: idle,
  }));

  const selected = render({
    host: "cedar-edge", devices: ["/dev/sdc", "/dev/sdd"], token: "fixture-secret", command: "fixture-command",
  }, true);
  assert.match(selected, /<dt>New node<\/dt><dd><strong>cedar-edge<\/strong>/);
  assert.match(selected, /<dt>Devices<\/dt><dd><code>\/dev\/sdc<\/code><code>\/dev\/sdd<\/code>/);
  assert.match(selected, /<dt>Token<\/dt><dd>Expired<\/dd>/);
  assert.match(selected, /role="alert".*Fresh join token required/);
  assert.match(selected, />Close</);
  assert.match(selected, />Back to Add node</);
  assert.doesNotMatch(selected, /aria-disabled|fixture-secret|fixture-command|Copy join command/);

  const denied = render({ host: "maple-edge", devices: [] }, false);
  assert.match(denied, /maple-edge/);
  assert.match(denied, /<dt>Device<\/dt><dd>Discovered on the new node<\/dd>/);
  assert.match(denied, /An administrator must create a fresh one-time join token/);
  assert.match(denied, /<button[^>]*aria-disabled="true"[^>]*><span[^>]*>Back to Add node/);
  assert.doesNotMatch(denied, /cedar-edge|\/dev\/sdc/);
});
