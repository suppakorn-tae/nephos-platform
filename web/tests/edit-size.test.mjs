// Checks A58's controlled form, current values and action permission.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/admin/sizes/edit-size.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { EditSize } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering triggered an action");
const render = overrides => renderToStaticMarkup(createElement(EditSize, {
  current: { full_name: "z2.medium", millivcpu: 2000, ram_mib: 4096, workload_count: 8 },
  draft: { vcpu: "2", ram_mib: "6144" },
  fields: {}, pending: false, canSubmit: true, reviewing: false, notice: "",
  onEdit: unexpected, onClose: unexpected, onSubmit: unexpected,
  ...overrides,
}));

test("A58 renders saved identity, controlled draft, and permitted actions", () => {
  const markup = render();
  assert.match(markup, /<dialog[^>]*aria-labelledby="edit-size-title"/);
  assert.match(markup, /<dt>Name<\/dt><dd>z2.medium<\/dd>/);
  assert.match(markup, /id="size-millivcpu"[^>]*inputMode="decimal"[^>]*value="2"/i);
  assert.match(markup, /id="size-ram_mib"[^>]*value="6144"/);
  assert.match(markup, /<dt>Orbs using it<\/dt><dd>8<\/dd>/);
  assert.match(markup, /Existing Orbs keep their current allocation\./);
  assert.match(markup, /type="submit"[^>]*><span class="button-label">Save size/);
  assert.doesNotMatch(markup, /disabled|Latest saved values/);
});

test("A58 renders alternate values and preserves the rejected draft when saving is unavailable", () => {
  const markup = render({
    current: { full_name: "edge.nano", millivcpu: 125, ram_mib: 512 },
    draft: { vcpu: ".125", ram_mib: "768" },
    fields: { ram_mib: ["RAM is unavailable."] },
    reviewing: true, canSubmit: false, notice: "Only administrators can change sizes.",
  });
  assert.match(markup, /<dd>edge\.nano<\/dd>/);
  assert.match(markup, /<dd>Unknown<\/dd>/);
  assert.match(markup, /Latest saved values · 0\.125 vCPU · 512 MiB RAM/);
  assert.match(markup, /Only administrators can change sizes\./);
  assert.match(markup, /id="size-millivcpu"[^>]*value="\.125"/);
  assert.match(markup, /id="size-ram_mib"[^>]*aria-invalid="true"[^>]*value="768"/);
  assert.match(markup, /RAM is unavailable\./);
  assert.match(markup, /<button[^>]*disabled=""[^>]*type="submit"[^>]*><span class="button-label">Save size/);
});
