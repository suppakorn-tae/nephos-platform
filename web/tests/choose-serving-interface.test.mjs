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
const unexpected = () => assert.fail("Rendering A73 must not dispatch a callback");

function render(overrides) {
  return renderToStaticMarkup(createElement(ChooseServingInterface, {
    node: "node-a", nodeName: "cedar",
    inventory: { kind: "ready", data: { items: [{ name: "lan0.42", vlan_id: 42, link_up: true }], total_size: 1 } },
    selected: { node_id: "node-a", interface: "lan0.42" },
    onSelect: unexpected, onApply: unexpected, onClose: unexpected, ...overrides,
  }));
}

test("A73 renders the scoped binding and literal VLAN from generated inventory", () => {
  const markup = render();
  assert.match(markup, /value="cedar"/);
  assert.match(markup, /lan0.42 · VLAN 42/);
  assert.match(markup, /value="Up"/);
  assert.match(markup, /value="Strata"/);
  assert.match(render({ selected: { node_id: "another-node", interface: "lan0.42" } }),
    /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
});

test("A73 reports loading once and hides unpermitted recovery actions", () => {
  assert.equal((render({ inventory: { kind: "loading" } }).match(/role="status"/g) ?? []).length, 1);
  const missing = render({
    inventory: { kind: "missing", problem: { title: "Refresh needed", request_id: "req-73" } },
    blockedRemoval: "A pool still uses this node.",
    onApply: undefined,
  });
  assert.match(missing, /role="alert".*Serving interface unavailable.*Request ID <code>req-73<\/code>/);
  assert.match(missing, /role="status".*Removal blocked.*A pool still uses this node/);
  assert.doesNotMatch(missing, />Refresh interfaces<|>Apply selection<\/span>/);
});

test("A73 leaves a stale binding unapplied and reports empty inventory separately", () => {
  const stale = render({ selected: { node_id: "node-a", interface: "gone" } });
  assert.match(stale, /role="alert".*Serving interface unavailable/);
  assert.match(stale, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
  assert.match(render({ inventory: { kind: "ready", data: { items: [], total_size: 0 } }, selected: undefined }),
    /role="status">Strata reported no interfaces/);
});
