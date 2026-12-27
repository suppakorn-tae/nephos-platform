// Covers O13 and O14 rendering, permissions and exact quota conversion.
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
const { QuotaEditor } = await import("../app/project/quotas/quota-editor.tsx");
const { parseQuotaCap, quotaDisplayValue } = await import("../app/project/quotas/use-quotas.ts");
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
    projectId, state: ready, onRetry: () => assert.fail("Render triggered a read"),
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
  const editor = createElement("p", null, "Quota editor content");
  const editHref = render().match(/class="dashboard-button quotas-edit"[^>]*href="([^"]+)/)?.[1];
  const editUrl = new URL(editHref.replaceAll("&amp;", "&"), "https://dashboard.example");
  assert.match(editUrl.pathname, /^\/project\/quotas\/?$/);
  assert.deepEqual([...editUrl.searchParams], [["project", projectId], ["view", "edit"]]);
  assert.match(render({ editor }), /Quota editor content/);
  for (const my_role of ["member", "viewer", null]) {
    const markup = render({ editor, state: { ...ready, project: { name: "nightly", my_role } } });
    assert.match(markup, /Only project owners can edit quotas/);
    assert.doesNotMatch(markup, /Edit quotas|Quota editor content/);
  }
  const readOnly = render({ editor, state: { ...ready, readOnly: true } });
  assert.match(readOnly, /The cluster is read-only/);
  assert.doesNotMatch(readOnly, /Edit quotas|Quota editor content/);
});

test("the editor shows scoped hints, units, and the optional uncapped Orbs line", () => {
  const lines = [...ready.lines, { resource: "orbs", used: 4, cap: null, source: "none" }];
  const editor = { errors: new Map([["/millivcpu", ["CPU rejected."]]]), formErrors: [], fieldValue: () => "" };
  const markup = renderToStaticMarkup(createElement(QuotaEditor, { name: "nightly", lines, editor }));
  assert.match(markup, /Only owners can change these\./);
  assert.match(markup, /vCPU · up to 3 decimal places[\s\S]*?aria-invalid="true"[\s\S]*?CPU rejected\./);
  assert.match(markup, /Empty: use the cluster default, 100 GiB\./);
  assert.match(markup, /Empty: use the cluster default, 0\./);
  assert.match(markup, /Orbs<\/label><input[^>]*readOnly=""[^>]*>[\s\S]*?Empty: no cap\./i);
  assert.match(markup, /With 0 pseudo public IPs, new Orbs in nightly get none\./);
});

test("quota cap parsing distinguishes zero and blank and converts units exactly", () => {
  assert.equal(parseQuotaCap("millivcpu", "2.010"), 2010);
  assert.equal(parseQuotaCap("millivcpu", ".001"), 1);
  assert.equal(parseQuotaCap("millivcpu", "9007199254740.991"), Number.MAX_SAFE_INTEGER);
  assert.throws(() => parseQuotaCap("millivcpu", "2.0100"), /up to 3 decimal places/);
  assert.throws(() => parseQuotaCap("millivcpu", "9007199254740.992"), /too large/);
  assert.equal(parseQuotaCap("ram_mib", "1.25"), 1280);
  assert.equal(parseQuotaCap("ram_mib", "0.0009765625"), 1);
  for (const field of ["millivcpu", "ram_mib"]) {
    const cap = Number.MAX_SAFE_INTEGER;
    assert.equal(parseQuotaCap(field, quotaDisplayValue(field, cap)), cap);
  }
  assert.throws(() => parseQuotaCap("ram_mib", "1.1"), /whole MiB/);
  assert.equal(parseQuotaCap("disk_gib", "  "), null);
  assert.equal(parseQuotaCap("public_ip", "0"), 0);
  assert.throws(() => parseQuotaCap("public_ip", "1.5"), /whole number/);
  assert.throws(() => parseQuotaCap("disk_gib", "-1"), /non-negative/);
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
