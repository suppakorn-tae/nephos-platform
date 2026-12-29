// Renders A47 directly to check the comparison and permitted callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { InvalidPoolLimits } = await import("../app/admin/pools/invalid-pool-limits.tsx");
jsx.deregister();

const inert = () => assert.fail("Rendering A47 must not invoke actions");

function render(overrides) {
  return renderToStaticMarkup(createElement(InvalidPoolLimits, {
    failure: { kind: "order" }, warning: 91, block: 77, savedWarning: 69, savedBlock: 93,
    onClose: inert, onEdit: inert, ...overrides,
  }));
}

test("A47 keeps last saved limits distinct and uses a common 0–100 scale", () => {
  const markup = render();
  assert.match(markup, /<dialog .*aria-labelledby="invalid-pool-limits-title"/);
  assert.match(markup, /Current limits<\/dt><dd>69% and 93%/);
  assert.match(markup, /Block new disks<\/strong><span>77%.*width:77%/);
  assert.match(markup, /Warn<\/strong><span>91%.*width:91%/);
  assert.match(markup, /The block would occur before the warning/);
  assert.match(markup, />Edit pool limits<\/span><\/button>/);

  const equal = render({ warning: 55, block: 55, savedWarning: undefined });
  assert.match(equal, /The block and warning levels coincide/);
  assert.match(equal, /Unknown and 93%/);
  assert.equal(equal.match(/width:55%/g).length, 2);
});

test("A47 reports observed conflicts and omits edit on permission refusal", () => {
  const conflict = render({ failure: { kind: "conflict", detail: "Capacity has changed." }, requestId: "pool-409" });
  assert.match(conflict, /Capacity has changed/);
  assert.match(conflict, /Request ID .*pool-409/);
  assert.match(conflict, />Refresh current limits<\/span><\/button>/);

  const refused = render({ failure: { kind: "permission" } });
  assert.match(refused, /Administrator access is required to save pool limits/);
  assert.match(refused, />Close<\/span><\/button>/);
  assert.doesNotMatch(refused, /Edit pool limits|Current limits|width:/);
});
