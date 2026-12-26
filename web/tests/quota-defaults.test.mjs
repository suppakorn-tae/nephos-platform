// Exercises the A55 default quotas rendering with typed fixtures and inert callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  // The shell reuses ProjectScope, which reads Next router state; the markup test stubs it.
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/admin/quota-defaults/\"; }\n", shortCircuit: true };
    }
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { QuotaDefaultsView } = await import("../app/admin/quota-defaults/quota-defaults-view.tsx");
jsx.deregister();

const quotaDefaults = { millivcpu: 16000, ram_mib: 32768, disk_gib: null, public_ip: 5, etag: "quotas-1" };
const inert = () => assert.fail("Rendering A55 must not perform an action");

function render(props = {}) {
  return renderToStaticMarkup(createElement(QuotaDefaultsView, {
    quotaDefaults, isAdmin: true, loading: false,
    onSave: inert, onRefresh: inert, onDismissReview: inert,
    ...props,
  }));
}

test("the form renders per-resource caps with display units from its inputs", () => {
  const markup = render();
  assert.match(markup, /<h1>Default quotas<\/h1>/);
  assert.match(markup, /Administration \/ Save defaults/);
  assert.match(markup, /Empty: no cap\. 0: none\./);
  assert.match(markup, /These are initial caps for new projects\. An empty value means unlimited\. Zero allows none\./);
  // Display units: millicores as vCPU, mebibytes as GiB; a null cap stays empty.
  assert.match(markup, /<input[^>]*id="quota-defaults-millivcpu"[^>]*value="16"/);
  assert.match(markup, /<input[^>]*id="quota-defaults-ram_mib"[^>]*value="32"/);
  assert.match(markup, /<input[^>]*id="quota-defaults-disk_gib"[^>]*value=""/);
  assert.match(markup, /<input[^>]*id="quota-defaults-public_ip"[^>]*value="5"/);
  assert.match(markup, /up to 3 decimal places/);
  assert.match(markup, /RAM \(GiB\)/);
  assert.match(markup, /Disk \(GiB\)/);
  assert.match(markup, /Pseudo public IPs/);
  assert.match(markup, /class="dashboard-button" data-variant="primary"><span class="button-label">Save defaults<\/span>/);
});

test("null caps render as empty inputs so unlimited stays visible", () => {
  const markup = render({
    quotaDefaults: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null },
  });
  assert.match(markup, /<input[^>]*id="quota-defaults-millivcpu"[^>]*value=""/);
  assert.match(markup, /<input[^>]*id="quota-defaults-ram_mib"[^>]*value=""/);
  assert.match(markup, /<input[^>]*id="quota-defaults-disk_gib"[^>]*value=""/);
  assert.match(markup, /<input[^>]*id="quota-defaults-public_ip"[^>]*value=""/);
});

test("a non-admin session loses the form and every mutation control", () => {
  const markup = render({ isAdmin: false });
  assert.match(markup, /Only administrators can change default quotas\./);
  assert.doesNotMatch(markup, /<input/);
  assert.doesNotMatch(markup, /data-variant="primary"/);
});

test("loading, failure, review, pending and violation states stay visible", () => {
  assert.match(render({ loading: true }), /role="status">Loading default quotas…/);
  const failed = render({
    failure: { title: "The default quotas are unavailable.", instruction: "Retry shortly.", requestId: "req-1" },
  });
  assert.match(failed, /The default quotas are unavailable\./);
  assert.match(failed, /<span class="button-label">Retry<\/span>/);
  const review = render({ reviewNotice: true });
  assert.match(review, /The default quotas changed since you loaded this page\./);
  assert.match(review, /Review the refreshed caps below, then save again to keep your edits\./);
  const pending = render({ pending: true });
  assert.match(pending, /Saving default quotas…/);
  assert.match(pending, /<span class="button-pending">Saving…<\/span>/);
  const rejected = render({
    mutationFailure: {
      messages: ["Nephos rejected the default quotas."],
      fields: { millivcpu: ["Use 0 or more."] },
    },
  });
  assert.match(rejected, /Nephos rejected the default quotas\./);
  assert.match(rejected, /Use 0 or more\./);
});
