// Exercises the G15 SSH keys screen rendering with typed fixtures and inert callbacks.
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
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/account/ssh-keys/\"; }\n", shortCircuit: true };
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
const { SshKeysView } = await import("../app/account/ssh-keys/ssh-keys-view.tsx");
jsx.deregister();

function key(id, overrides = {}) {
  return {
    id,
    name: "laptop",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2tae@laptop",
    fingerprint: "SHA256:q3Vt…8fPz",
    type: "ed25519",
    created_at: "2026-10-02T09:00:00Z",
    last_used_at: null,
    etag: '"key-1"',
    ...overrides,
  };
}

// The added column is an absolute date, so it stays deterministic outside the browser clock.
const now = new Date();
const page = {
  items: [
    key("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01"),
    key("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", {
      name: "desktop", fingerprint: "SHA256:Lk2a…0QwE", created_at: "2026-09-14T09:00:00Z",
      last_used_at: now.toISOString(), etag: '"key-2"',
    }),
    key("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", {
      name: "ci-bot", type: "rsa 4096", fingerprint: "SHA256:7hYc…mR1s",
      created_at: "2026-09-01T09:00:00Z", etag: '"key-3"',
    }),
  ],
  total_size: 3,
};

const navigation = { filter: "", number: 1, pageSize: 25, sort: "name-asc" };
const inert = () => assert.fail("Rendering G15 must not perform an action");
const footerOf = markup => markup.slice(markup.lastIndexOf("<footer>"));

function render(props = {}) {
  return renderToStaticMarkup(createElement(SshKeysView, {
    page, navigation, loading: false, detail: { kind: "closed" }, reviewNotice: false,
    addOpen: false, addPending: false, addFailure: null,
    onOpenAdd: inert, onCloseAdd: inert, onCreateKey: inert,
    canView: () => true, canCopy: () => true, onViewKey: inert, onCloseDetail: inert, onCopyKey: inert, canRemove: () => true, onRemove: inert,
    onFilter: inert, onSortChange: inert, onPageSize: inert,
    onRefresh: inert, onPreviousPage: inert, onNextPage: inert, onDismissReview: inert,
    ...props,
  }));
}

test("the directory shows every column, the count, the labels and the enabled add entry", () => {
  const markup = render();
  assert.match(markup, /<h1>SSH keys<\/h1>/);
  assert.match(markup, /Public keys you can put on new Orbs\. Nephos never stores a private key\./);
  assert.match(markup, /<h2[^>]*>SSH keys<span[^>]*> \(3\)<\/span>/);
  for (const label of ["Name", "Type", "Fingerprint", "Added", "Last used"]) {
    assert.ok(markup.includes(label), "missing column " + label);
  }
  assert.match(markup, /laptop[\s\S]*ed25519[\s\S]*SHA256:q3Vt…8fPz/);
  assert.match(markup, /2 Oct 2026/);
  assert.match(markup, /14 Sep 2026/);
  assert.match(markup, /Never/);
  assert.match(markup, /Today/);
  assert.match(markup, /placeholder="Filter keys"/);
  assert.match(markup, /1–3 of 3/);
  // G16 owns the add-key flow: the entry is enabled here and the drawer mounts only when open.
  assert.match(markup, /Add SSH key/);
  assert.match(markup, /<button[^>]*data-variant="primary"[^>]*><span class="button-label">\+ Add SSH key<\/span><\/button>/);
  assert.doesNotMatch(markup, /role="dialog"/);
  for (const entry of page.items) {
    for (const action of ["View", "Copy", "Remove"]) {
      assert.ok(markup.includes(`aria-label="${action} ${entry.name}"`));
    }
  }
  // First page without a cursor: both paging buttons stay unavailable.
  assert.equal((footerOf(markup).match(/aria-disabled="true"/g) ?? []).length, 2);
});

test("empty and filtered-empty states stay distinct and offer the permitted action", () => {
  const empty = render({ page: { items: [], total_size: 0 } });
  assert.match(empty, /No SSH keys yet/);
  const filtered = render({
    page: { items: [], total_size: 3 }, navigation: { ...navigation, filter: "zz" },
  });
  assert.match(filtered, /No keys match this filter/);
  assert.match(filtered, /Clear filters/);
});

test("loading, failure and the 412 review notice keep their visible state", () => {
  const loading = render({ loading: true });
  assert.match(loading, /Loading SSH keys/);
  const failed = render({
    failure: { title: "The SSH key list is unavailable.", instruction: "Retry shortly.", requestId: "req-7" },
  });
  assert.match(failed, /The SSH key list is unavailable\./);
  assert.match(failed, /req-7/);
  assert.match(failed, /Retry/);
  const review = render({ reviewNotice: true });
  assert.match(review, /Your SSH keys changed since you loaded this page\./);
  assert.match(review, /Dismiss/);
});

test("a later page with a cursor enables both paging buttons", () => {
  const later = render({
    page: { items: page.items.slice(0, 1), total_size: 42, next_page_token: "tok" },
    navigation: { ...navigation, number: 2 },
  });
  assert.match(later, /26–42 of 42/);
  assert.equal((footerOf(later).match(/aria-disabled="true"/g) ?? []).length, 0);
});

test("G20 renders the selected key's detail response and keeps a read-only action set", () => {
  const selected = { ...page.items[2], name: "deployment", type: undefined, last_used_at: null,
    fingerprint: "SHA256:changedFingerprint", public_key: "ssh-rsa synthetic-public-key" };
  const drawer = render({ detail: { kind: "ready", key: selected } }).match(/<dialog[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(drawer);
  assert.match(drawer, /SSH key details/);
  assert.match(drawer, /<dt>Name<\/dt><dd[^>]*>deployment<\/dd>/);
  assert.match(drawer, /<dt>Key type<\/dt><dd>Unknown<\/dd>/);
  assert.match(drawer, /<dt>Fingerprint<\/dt><dd[^>]*>SHA256:changedFingerprint<\/dd>/);
  assert.match(drawer, /<dt>Added<\/dt><dd>1 Sep 2026<\/dd>/);
  assert.match(drawer, /<dt>Last used<\/dt><dd>Never<\/dd>/);
  assert.match(drawer, /Next step/);
  assert.equal(drawer.match(/<button\b/g)?.length, 2);
  assert.match(drawer, /aria-label="Close details"/);
  assert.match(drawer, />Close<\/span>/);
  assert.doesNotMatch(drawer, /synthetic-public-key/);
});

test("G20 only renders key details after an authorized read", () => {
  const selected = page.items[0];
  const failure = { title: "Unavailable", instruction: "Return to SSH keys.", requestId: "req-g20" };
  for (const detail of [
    { kind: "loading" },
    { kind: "error", key: selected, failure },
    { kind: "denied", failure },
  ]) {
    const drawer = render({ detail }).match(/<dialog[\s\S]*?<\/dialog>/)?.[0];
    assert.ok(drawer);
    assert.doesNotMatch(drawer, /<dl|Next step/);
    if (detail.kind === "loading") assert.match(drawer, /Loading SSH key…/);
    else assert.match(drawer, /req-g20/);
    assert.equal(drawer.includes(">Retry</span>"), detail.kind === "error");
  }
});

test("G27 keeps fixed action slots and renders only the commands permitted for each key", () => {
  const alternate = key("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", { name: "backup" });
  const markup = render({
    page: { items: [page.items[0], alternate], total_size: 2 },
    canView: entry => entry.id === alternate.id,
    canCopy: entry => entry.id !== alternate.id,
    canRemove: () => false,
  });
  assert.equal(markup.match(/class="ssh-key-action"/g)?.length, 6);
  assert.match(markup, /aria-label="Copy laptop".*aria-label="View backup"/s);
  assert.doesNotMatch(markup, /aria-label="(?:View laptop|Copy backup|Remove [^"]+)"|role="alertdialog"/);
});
