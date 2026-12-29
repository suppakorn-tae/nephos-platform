import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/admin/sizes/remove-size.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { RemoveSize } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering triggered a callback");
const target = { full_name: "n1.large", millivcpu: 4000, ram_mib: 8192, workload_count: 0 };
const render = props => renderToStaticMarkup(createElement(RemoveSize, {
  target, impact: "Future picks exclude this size.", pending: false, onClose: unexpected, onConfirm: unexpected,
  ...props,
}));

test("A59 renders the selected target, supplied impact, and explicit actions", () => {
  const markup = render();
  assert.match(markup, /role="alertdialog" aria-labelledby="remove-size-title" aria-describedby="remove-size-impact"/);
  assert.match(markup, /Remove n1\.large from the picker\?/);
  assert.match(markup, /Future picks exclude this size\./);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, />Cancel<\/span>/);
  assert.match(markup, /data-variant="destructive"><span class="button-label">Delete size/);
  assert.doesNotMatch(markup, /disabled/);
});

test("A59 renders refreshed values, impact and denied confirmation from props", () => {
  const markup = render({
    target: { ...target, full_name: "edge.nano", millivcpu: 125, ram_mib: 512, workload_count: 2 },
    previous: target, impact: "Existing allocations stay unchanged.", blockedReason: "Removal is unavailable.",
  });
  assert.match(markup, /Remove edge\.nano from the picker\?/);
  assert.match(markup, /Existing allocations stay unchanged\./);
  assert.match(markup, /Previously reviewed<\/dt><dd>n1\.large · 4 vCPU · 8192 MiB RAM/);
  assert.match(markup, /Latest saved values<\/dt><dd>edge\.nano · 0\.125 vCPU · 512 MiB RAM/);
  assert.match(markup, /role="alert">Removal is unavailable\./);
  assert.match(markup, /<button disabled=""[^>]*data-variant="destructive"/);
});
