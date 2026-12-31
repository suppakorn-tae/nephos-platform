import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/admin/network/choose-serving-interface.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs",
  packages: "external", loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { ChooseServingInterface } = module.exports;
const unexpected = () => assert.fail("Rendering A74 dispatched a callback");
const update = {
  ip_pool: "pool-a", etag: '"v3"',
  bindings: [{ node_id: "node-b", interface: "other0" }, { node_id: "node-a", interface: "uplink.42" }],
};

function render(overrides) {
  return renderToStaticMarkup(createElement(ChooseServingInterface, {
    node: "node-a", nodeName: "cedar",
    inventory: { kind: "ready", data: { items: [{ name: "uplink.42", vlan_id: 42, link_up: true }] } },
    selected: update.bindings[1],
    missingBinding: { poolName: "storage-lan", update, problem: { request_id: "req-pool-a" } },
    onSelect: unexpected, onApply: unexpected, onClose: unexpected, onRefresh: unexpected,
    ...overrides,
  }));
}

test("A74 reports the attempted binding for the scoped node once, even with older ready inventory", () => {
  const markup = render();
  assert.match(markup, /<h2[^>]*>Interface unavailable<\/h2>/);
  assert.match(markup, /<dt>Pool<\/dt><dd><strong>storage-lan<\/strong><\/dd><dt>Node<\/dt><dd>cedar<\/dd>/);
  assert.match(markup, /<dt>Interface<\/dt><dd>uplink\.42<\/dd><dt>Status<\/dt><dd>Missing from Strata inventory<\/dd>/);
  assert.equal((markup.match(/role="alert"/g) ?? []).length, 1);
  assert.match(markup, /role="alert".*Interface missing from inventory.*Request ID <code>req-pool-a<\/code>/);
  assert.match(markup, /Choose another interface/);
  assert.doesNotMatch(markup, /other0|Apply selection|role="combobox"/);
});

test("A74 gates recovery and distinguishes unrelated or unconfirmed bindings", () => {
  const denied = render({ onRefresh: undefined });
  assert.match(denied, />Close<\/span>/);
  assert.doesNotMatch(denied, /Choose another interface|refresh the list/);
  const unrelated = render({ missingBinding: { poolName: "other-pool", update: { ...update, bindings: update.bindings.slice(0, 1) } } });
  assert.match(unrelated, /<h2[^>]*>Choose serving interface<\/h2>/);
  assert.doesNotMatch(unrelated, /Missing from Strata inventory/);
  const down = render({
    missingBinding: undefined,
    inventory: { kind: "ready", data: { items: [{ name: "uplink.42", link_up: false }], next_page_token: "next" } },
  });
  assert.match(down, /value="Down"/);
  assert.doesNotMatch(down, /Missing from Strata inventory/);
});
