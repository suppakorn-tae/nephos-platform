// Covers O24’s prop-driven rendering and write eligibility.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/project/monitoring/delete-alert-policy.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { DeleteAlertPolicy } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering triggered an action");
const policy = { id: "policy-cpu", name: "CPU capacity", built_in: null, etag: '"cpu-1"' };
const render = overrides => renderToStaticMarkup(createElement(DeleteAlertPolicy, {
  projectId: "project-ml", policy, impact: "CPU samples will stop opening incidents.", canDelete: true,
  onDelete: unexpected, onCancel: unexpected, onRefresh: unexpected, ...overrides,
}));
const disabledDelete = /<button[^>]*aria-disabled="true"[^>]*data-variant="destructive"/;

test("O24 renders the selected policy, supplied impact and idle controls", () => {
  const markup = render();
  assert.match(markup, /role="alertdialog"/);
  assert.match(markup, /Delete the CPU capacity policy\?/);
  assert.match(markup, /CPU samples will stop opening incidents\./);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, />Cancel</);
  assert.match(markup, />Delete policy</);
  assert.doesNotMatch(markup, /aria-disabled|aria-busy/);
});

test("O24 blocks deletion without permission, a current version, or a known impact, and protects built-ins", () => {
  for (const [props, reason] of [
    [{ canDelete: false }, "You need permission to delete this policy."],
    [{ policy: { ...policy, built_in: "node_down" } }, "Built-in policies are protected from deletion."],
    [{ policy: { ...policy, etag: undefined } }, "The current policy version is unavailable."],
    [{ impact: "" }, "Policy impact is unavailable."],
  ]) {
    const markup = render(props);
    assert.match(markup, disabledDelete);
    assert.ok(markup.includes(reason));
  }
});

test("O24 blocks a stale or pending write and provides stale recovery", () => {
  const stale = render({ feedback: { kind: "stale", instruction: "The policy changed.", requestId: "request-412" } });
  assert.match(stale, disabledDelete);
  assert.match(stale, /Refresh and review/);
  assert.match(stale, /Request ID request-412/);
  const pending = render({ pending: true });
  assert.match(pending, disabledDelete);
  assert.match(pending, /aria-busy="true"/);
  assert.match(pending, /Deleting…/);
});
