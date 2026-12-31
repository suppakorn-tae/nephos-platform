// Checks the shared picker rendering from controlled A82 inputs without emitting actions.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { availablePartition, inventory, spareDisk } from "./fixtures/disk-picker-inventory.ts";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../app/admin/nodes/select-node-disks.tsx", import.meta.url))],
  bundle: true, platform: "node", format: "cjs", jsx: "automatic", write: false,
  packages: "external", loader: { ".css": "empty" },
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  createRequire(import.meta.url), module, module.exports,
);
const { SelectNodeDisks } = module.exports;
const idle = () => assert.fail("Rendering A82 cannot emit actions");

function view(checkedDeviceIds, disks = inventory) {
  return renderToStaticMarkup(createElement(SelectNodeDisks, {
    selection: {
      draft: { node_name: "boreas", ttl_s: 1800 }, report: "", inventory: disks, canGenerate: true,
      picker: { checkedDeviceIds, onToggleDevice: idle, onDone: idle },
    },
    state: { kind: "edit" }, denied: false, nameInput: createRef(), pickerOpen: true,
    onPickerOpenChange: idle, onGenerate: idle, onClose: idle,
  }));
}

test("A82 reflects checked inventory paths once and keeps Generate unavailable", () => {
  const html = view([availablePartition, availablePartition, "/dev/absent"]);
  assert.match(html, /Choose disks and partitions/);
  assert.match(html, /value="boreas"/);
  assert.match(html, /Done \(1 selected\)/);
  assert.equal((html.match(/role="checkbox"/g) ?? []).length, 2);
  assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 1);
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>Generate join command/);
  assert.match(view([]), /Done \(0 selected\)/);
});

test("A82 keeps an unavailable selection visible and asks for removal before Done", () => {
  const disks = inventory.map(disk => disk.path === spareDisk ? { ...disk, unavailableReason: "Formatted" } : disk);
  const html = view([spareDisk], disks);
  assert.match(html, /aria-checked="true"/);
  assert.match(html, /Formatted/);
  assert.match(html, /Uncheck unavailable devices to apply this selection/);
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>Done \(1 selected\)/);
  assert.doesNotMatch(view([], disks), /Uncheck unavailable devices/);
});
