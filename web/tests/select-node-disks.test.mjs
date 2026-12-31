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
const idle = () => assert.fail("Rendering A80 cannot emit actions");

function view(diskSelection, state = {}, denied = false) {
  return renderToStaticMarkup(createElement(AddNode, {
    state: { kind: "edit", ...state, diskSelection }, denied,
    onGenerate: idle, onCopy: idle, onBack: idle, onClose: idle,
  }));
}

test("A80 renders the owner's discovery draft and enables only the supplied actions", () => {
  const draft = { node_name: "foothill-7" };
  const output = view({ draft, report: "", canGenerate: true, onNameChange: idle,
    onReportChange: idle, onImportInventory: idle });
  assert.match(output, /Detect on the new node/);
  assert.match(output, /Choose and confirm in the terminal/);
  assert.match(output, /value="foothill-7"/);
  assert.match(output, /Add disk or partition/);
  assert.match(output, /Import device inventory for automation/);
  assert.doesNotMatch(output, /aria-disabled="true"|One-time command|Paste JSON output/);
  const denied = view({ draft, report: "", canGenerate: true }, {}, true);
  assert.doesNotMatch(denied, /Add disk or partition|Import device inventory for automation/);
  assert.match(denied, /aria-disabled="true"[^>]*><span[^>]*>Generate join command/);
});

test("A80 presents selected devices, pending controls and safe rejection by owner state", () => {
  const draft = { node_name: "sierra-2", disk_device: "/dev/sdh2" };
  const inventory = [{ kind: "partition", path: draft.disk_device, model: "Example 8", sizeBytes: 24 * 2 ** 30, partition: 2 }];
  const selection = { draft, inventory, report: "", canGenerate: false, onDiskSelect: idle };
  const output = view(selection, {
    requestId: "request-42", error: "Review the selected device.", validation: { name: [], disks: ["Device is busy."] },
  });
  assert.match(output, /Selected devices/);
  assert.match(output, /Example 8 · 24 GiB · Partition 2/);
  assert.match(output, /\/dev\/sdh2/);
  assert.match(output, /Request ID request-42/);
  assert.match(output, /id="node-disk-error"[^>]*>Device is busy/);
  const pending = view({ ...selection, canGenerate: true, onNameChange: idle }, { pending: true });
  assert.match(pending, /<input[^>]*readOnly=""[^>]*value="sierra-2"/i);
  assert.match(pending, /<button(?=[^>]*aria-busy="true")(?=[^>]*aria-disabled="true")/);
  assert.match(pending, /<button(?=[^>]*disabled="")(?=[^>]*aria-label="Close")/);
});
