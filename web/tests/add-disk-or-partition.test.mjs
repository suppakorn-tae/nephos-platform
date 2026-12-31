import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../app/admin/nodes/add-node.tsx", import.meta.url))],
  bundle: true, platform: "node", format: "cjs", jsx: "automatic", write: false,
  packages: "external", loader: { ".css": "empty" },
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  createRequire(import.meta.url), module, module.exports,
);
const { AddNode } = module.exports;
const idle = () => assert.fail("Rendering A81 cannot emit actions");
const path = "/dev/test-spare";

function view(onToggleDevice) {
  return renderToStaticMarkup(createElement(AddNode, {
    state: { kind: "edit", diskSelection: {
      draft: { node_name: "tamarack" },
      report: "",
      canGenerate: false,
      inventory: [{ kind: "disk", path, sizeBytes: 2 ** 30 }],
      picker: { checkedDeviceIds: [path], onToggleDevice, onDone: idle },
    } },
    denied: false, onGenerate: idle, onCopy: idle, onBack: idle, onClose: idle,
  }));
}

test("A81 enters from the A80 draft only when the owner supplies selection permission", () => {
  const allowed = view(idle);
  assert.match(allowed, /Add disk or partition/);
  assert.match(allowed, /Detect on the new node/);
  assert.doesNotMatch(allowed, /Selected devices|test-spare|Done \(/);
  const denied = view(undefined);
  assert.doesNotMatch(denied, /Add disk or partition|Done \(/);
  assert.match(denied, /aria-disabled="true"[^>]*><span[^>]*>Generate join command/);
});
