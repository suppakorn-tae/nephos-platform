// Covers O13 rendering with quota lines, permissions and read-state fixtures.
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
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }", shortCircuit: true };
    }
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { QuotasView } = await import("../app/project/quotas/quotas-view.tsx");
const { ToastProvider } = await import("../components/feedback/toast.tsx");
jsx.deregister();

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const ready = {
  kind: "ready",
  project: { name: "nightly", my_role: "owner" },
  readOnly: false,
  lines: [
    { resource: "millivcpu", used: 1251, cap: 4000, source: "project" },
    { resource: "ram_mib", used: 1536, cap: null, source: "none" },
    { resource: "public_ip", used: 1, cap: 0, source: "cluster_default" },
    { resource: "disk_gib", used: 128, cap: 100, source: "cluster_default" },
  ],
};

function render(props = {}) {
  return renderToStaticMarkup(createElement(ToastProvider, null, createElement(QuotasView, {
    projectId, state: ready, editing: false, onRetry: () => assert.fail("Render triggered a read"),
    ...props,
  })));
}

test("quota lines keep exact units, separate unlimited and zero, and show each cap source", () => {
  const markup = render();
  for (const label of ["Resource", "Used", "Cap", "Cap comes from"]) {
    assert.match(markup, new RegExp('scope="col">' + label + "</th>"));
  }
  assert.match(markup, /vCPU[\s\S]*?1\.251 of 4[\s\S]*?Set for nightly/);
  assert.match(markup, /RAM[\s\S]*?1\.5 GiB · no cap[\s\S]*?No cap[\s\S]*?None/);
  assert.match(markup, /Pseudo public IPs[\s\S]*?1 of 0[\s\S]*?Cluster default/);
  assert.match(markup, /Disk[\s\S]*?data-level="limit"[\s\S]*?width:100%[\s\S]*?128 of 100 GiB/);
  assert.equal(markup.match(/class="quota-meter"/g)?.length, 2);
});

test("edit is scoped to the current project owner and a writable cluster", () => {
  assert.ok(render().includes('/project/quotas/?project=' + projectId + '&amp;view=edit'));
  assert.match(render({ editing: true }), /Back to quotas/);
  for (const my_role of ["member", "viewer", null]) {
    const markup = render({ editing: true, state: { ...ready, project: { name: "nightly", my_role } } });
    assert.match(markup, /Only project owners can edit quotas/);
    assert.doesNotMatch(markup, /Edit quotas|Back to quotas/);
  }
  const readOnly = render({ state: { ...ready, readOnly: true } });
  assert.match(readOnly, /The cluster is read-only/);
  assert.doesNotMatch(readOnly, /Edit quotas/);
});

test("loading, missing scope, empty and failed reads render their own feedback", () => {
  assert.match(render({ state: { kind: "loading" } }), /Loading project quotas/);
  assert.match(render({ projectId: undefined }), /Select a project to open its quotas/);
  assert.match(render({ state: { ...ready, lines: [] } }), /No quota resources to display/);
  const failed = render({ state: {
    kind: "failed", failure: { title: "Quotas unavailable.", instruction: "Try again.", requestId: "req-13" },
  } });
  assert.match(failed, /Quotas unavailable[\s\S]*?req-13[\s\S]*?Retry/);
  assert.doesNotMatch(failed, /Edit quotas|role="table"/);
});
