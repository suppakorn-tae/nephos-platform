// Exercises member directory rendering and the O12 client bindings.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError, createClient } from "../data/client.ts";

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
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/project/members/\"; }\n", shortCircuit: true };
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
const { MembersView } = await import("../app/project/members/members-view.tsx");
const { ToastProvider } = await import("../components/feedback/toast.tsx");
jsx.deregister();

function member(id, kind, username, displayName, overrides = {}) {
  return {
    account: { id, kind, username, display_name: displayName },
    role: "owner",
    added_at: "2026-10-02T09:00:00Z",
    last_active_at: null,
    ...overrides,
  };
}

const page = {
  items: [
    member("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", "local", "tae", "Tae",
      { role: "owner", last_active_at: "2026-12-26T09:00:00Z" }),
    member("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", "sso", "mai@homelab", "Mai",
      { role: "member", last_active_at: "2026-12-25T06:40:00Z" }),
    member("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", "local", "pim", "Pim",
      { role: "viewer" }),
  ],
  total_size: 3,
};

const navigation = { filter: "", role: "all", number: 1, pageSize: 25, sort: "name-asc" };
const selection = { kind: "selected", projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07" };
const inert = () => assert.fail("Rendering O10 must not perform an action");
const footerOf = markup => markup.slice(markup.lastIndexOf("<footer>"));

function render(props = {}) {
  return renderToStaticMarkup(createElement(ToastProvider, null, createElement(MembersView, {
    selection, page, navigation, loading: false, projectName: "ml",
    onFilter: inert, onRoleChange: inert, onSortChange: inert, onPageSize: inert,
    onRefresh: inert, onPreviousPage: inert, onNextPage: inert,
    ...props,
  })));
}

test("the member list shows every column, the counts and the pagination range", () => {
  const markup = render();
  assert.match(markup, /<h2[^>]*>Members<span[^>]*> \(3\)<\/span>/);
  for (const label of ["Name", "Account", "Role", "Added", "Last active"]) {
    assert.ok(markup.includes(label), "missing column " + label);
  }
  assert.match(markup, /Tae[\s\S]*tae/);
  assert.match(markup, /mai@homelab/);
  assert.match(markup, /Local/);
  assert.match(markup, /SSO/);
  assert.match(markup, /Owner/);
  assert.match(markup, /Member/);
  assert.match(markup, /Viewer/);
  assert.match(markup, /2 Oct 2026/);
  assert.match(markup, /placeholder="Filter members"/);
  assert.match(markup, /All roles/);
  assert.match(markup, /1–3 of 3/);
  // The role legend and the SSO note stay part of the screen copy.
  assert.match(markup, /Everything a member can do, plus people, roles, quotas and deleting ml\./);
  assert.match(markup, /Creates, uses and deletes Orbs, disks and networks in ml\./);
  assert.match(markup, /Sees everything in ml and changes nothing\./);
  assert.match(markup, /SSO users get their role here too\. Nephos never reads roles from SSO groups\./);
  // First page without a cursor: both paging buttons stay unavailable.
  assert.equal((footerOf(markup).match(/aria-disabled="true"/g) ?? []).length, 2);
});

test("the read-only screen carries no member mutation control", () => {
  const markup = render();
  // Only the role filter and the rows-per-page select exist; rows carry no role selector.
  assert.equal(markup.match(/role="combobox"/g)?.length, 2);
  assert.ok(!markup.includes("aria-haspopup"), "no row action menu on a viewer-only screen");
  assert.ok(!markup.includes("Change role") && !markup.includes("Remove"), "no mutation labels");
  // The add-member entry stays visible but unavailable: O11 owns addMember.
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*>[\s\S]*?Add member/);
});

test("owners see the role control and both inline actions, with the current role marked", () => {
  const actions = {
    canManage: true, canSubmit: false, pending: false, messages: [],
    onOpenRemove: inert, onClose: inert, onChangeRole: inert, onConfirm: inert,
  };
  const update = { ...page, items: [{ ...page.items[0], etag: '"role-1"' }] };
  const owner = render({ page: update, actions });
  assert.match(owner, /<button[^>]*aria-label="Role for Tae: Owner"/);
  assert.match(owner, /<button[^>]*aria-label="Change role for Tae"/);
  assert.match(owner, /<button[^>]*aria-label="Remove Tae"/);
  assert.match(owner, /role="menuitemradio"[^>]*aria-label="Owner"[^>]*aria-checked="true"/);
  assert.equal((owner.match(/role="menuitemradio"/g) ?? []).length, 3);
  assert.match(owner, /role="separator"[\s\S]*Remove from ml/);
  assert.doesNotMatch(owner, /role="menuitemradio"[^>]*aria-disabled/);

  const member = render({ page: update, actions: { ...actions, canManage: false } });
  assert.match(member, /<span class="members-label" aria-hidden="true">Role<\/span><span>Owner<\/span>/);
  assert.doesNotMatch(member, /aria-haspopup="menu"|Change role for Tae|Remove Tae/);

  const noTag = render({ page: { ...update, items: [page.items[0]] }, actions });
  assert.match(noTag, /title="Refresh the member list to get the current role version\."/);
  assert.equal((noTag.match(/role="menuitemradio"[^>]*aria-disabled="true"/g) ?? []).length, 2);
  assert.doesNotMatch(noTag, /role="menuitem"[^>]*aria-disabled/);
});

test("member writes use the scoped URL, a merge patch with If-Match and a bodyless delete", async () => {
  const paths = { project: selection.projectId, account: page.items[0].account.id };
  const expectedUrl = `/api/v1/projects/${paths.project}/members/${paths.account}`;
  const saved = { ...page.items[0], role: "viewer" };
  const signal = new globalThis.AbortController().signal;
  const calls = [];
  const client = createClient(async (url, options) => {
    calls.push({ url, ...options });
    return options.method === "PATCH" ? globalThis.Response.json(saved, { headers: { ETag: '"role-2"' } })
      : new globalThis.Response(null, { status: 204 });
  });
  const updated = await client.changeMemberRole({ ...paths, etag: '"role-1"', role: "viewer" }, signal);
  assert.deepEqual(updated, { ...saved, etag: '"role-2"' });
  assert.equal(await client.removeMember(paths, signal), undefined);
  assert.deepEqual(calls.map(({ url, method, body, signal, headers }) => ({ url, method, body, signal, headers })), [
    { url: expectedUrl, method: "PATCH", body: '{"role":"viewer"}', signal,
      headers: { "Content-Type": "application/merge-patch+json", "If-Match": '"role-1"' } },
    { url: expectedUrl, method: "DELETE", body: undefined, signal, headers: {} },
  ]);

  const wrongMember = createClient(async () => globalThis.Response.json(page.items[1]));
  await assert.rejects(wrongMember.changeMemberRole({ ...paths, etag: '"role-1"', role: "viewer" }),
    error => error instanceof ApiError && error.status === 0);
});

test("a missing project scope stays an explicit empty state", () => {
  const markup = render({ selection: { kind: "missing" }, projectName: undefined });
  assert.match(markup, /Select a project to open its members\./);
  assert.ok(!markup.includes('aria-label="Members"'), "no member collection without a scope");
  assert.ok(!markup.includes("Members ("), "no count without a scope");
});

test("empty and filtered-empty states stay distinct and offer the permitted action", () => {
  const empty = render({ page: { items: [], total_size: 0 } });
  assert.match(empty, /No members yet/);
  const filtered = render({
    page: { items: [], total_size: 3 },
    navigation: { ...navigation, filter: "zz" },
  });
  assert.match(filtered, /No members match/);
  assert.match(filtered, /Clear filters/);
});

test("loading, failure and later pages keep their visible state", () => {
  const loading = render({ loading: true });
  assert.match(loading, /Loading members/);
  const failed = render({ failure: { title: "Couldn’t load members.", instruction: "Retry shortly.", requestId: "req-7" } });
  assert.match(failed, /Couldn’t load members\./);
  assert.match(failed, /req-7/);
  assert.match(failed, /Retry/);
  const later = render({
    page: { items: page.items.slice(0, 1), total_size: 42, next_page_token: "tok" },
    navigation: { ...navigation, number: 2 },
  });
  assert.match(later, /26–42 of 42/);
  // A later page with a cursor enables both paging buttons.
  assert.equal((footerOf(later).match(/aria-disabled="true"/g) ?? []).length, 0);
});
