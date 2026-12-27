// Exercises the A11 directory and A49 row actions with typed fixtures and inert callbacks.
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
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/admin/users/\"; }\n", shortCircuit: true };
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
const {
  UsersView, createPasswordHint, createUserHelper, resetAccountSummary, resetPasswordGuidance,
} = await import("../app/admin/users/users-view.tsx");
jsx.deregister();

function user(id, overrides = {}) {
  return {
    id,
    kind: "local",
    username: "tae",
    display_name: "Tae",
    is_admin: true,
    sign_in: { has_password: true, has_sso: false, sso_only: false },
    created_at: "2026-10-02T09:00:00Z",
    projects_created: 4,
    max_projects: 5,
    over_limit: false,
    ...overrides,
  };
}

const page = {
  items: [
    user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", { last_sign_in_at: "2026-12-26T07:02:00Z" }),
    user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", {
      kind: "sso", username: "mai@homelab", display_name: "Mai", is_admin: false,
      sign_in: { has_password: true, has_sso: true, sso_only: true },
      projects_created: 2, last_sign_in_at: "2026-12-25T06:40:00Z",
    }),
    user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b05", {
      username: "guest", display_name: "Guest", is_admin: false, disabled: true,
      projects_created: 0, last_sign_in_at: null, max_projects: null,
    }),
  ],
  total_size: 3,
};

const navigation = { filter: "", kind: "all", number: 1, pageSize: 25, sort: "name-asc" };
const inert = () => assert.fail("Rendering A11 must not perform an action");
const footerOf = markup => markup.slice(markup.lastIndexOf("<footer>"));

function render(props = {}) {
  return renderToStaticMarkup(createElement(UsersView, {
    page, navigation, isAdmin: true, loading: false,
    onCreate: inert, onEdit: inert, onResetPassword: inert, onSetDisabled: inert, onDelete: inert,
    onFilter: inert, onKindChange: inert, onSortChange: inert, onPageSize: inert,
    onRefresh: inert, onPreviousPage: inert, onNextPage: inert,
    ...props,
  }));
}

test("the admin list shows every column, the create action and the pagination range", () => {
  const markup = render();
  assert.match(markup, /<h2[^>]*>Users<span[^>]*> \(3\)<\/span>/);
  for (const label of ["Name", "Account", "Admin", "Projects created", "Last sign-in", "Status"]) {
    assert.ok(markup.includes(label), "missing column " + label);
  }
  assert.match(markup, /Tae[\s\S]*tae/);
  assert.match(markup, /mai@homelab/);
  assert.match(markup, /4 of 5/);
  assert.match(markup, /0 · no limit|0 · no limit/);
  assert.match(markup, /Active/);
  assert.match(markup, /Disabled/);
  assert.match(markup, /placeholder="Filter by name or account"/);
  assert.match(markup, /Create local user/);
  assert.match(markup, /1–3 of 3/);
  // First page without a cursor: both paging buttons stay unavailable.
  assert.equal((footerOf(markup).match(/aria-disabled="true"/g) ?? []).length, 2);
});

test("A49 keeps common actions inline and reserves the overflow for deletion", () => {
  const [tae, mai, guest] = render().match(/<li>.*?<\/li>/g);
  assert.match(tae, /aria-label="Edit Tae".*aria-label="Edit account for Tae".*aria-label="Disable Tae".*aria-label="Reset password for Tae"/);
  assert.match(mai, /aria-label="Disable Mai"/);
  assert.doesNotMatch(mai, /aria-label="Reset password/);
  assert.doesNotMatch(tae + mai, /aria-haspopup="menu"/);
  assert.match(guest, /aria-label="Enable Guest"/);
  assert.doesNotMatch(guest, /aria-label="(?:Disable|Reset password)/);
  assert.match(guest, /aria-label="Actions for Guest" aria-haspopup="menu"/);
  assert.match(guest, /role="menuitem".*Delete user/);
  assert.equal(guest.match(/role="menuitem"/g)?.length, 1);
});

test("a non-admin loses the collection and every mutation control", () => {
  const markup = render({ isAdmin: false });
  assert.match(markup, /Only administrators can manage users/);
  assert.ok(!markup.includes("Create local user"));
  assert.ok(!markup.includes("aria-haspopup"));
  assert.ok(!markup.includes("mai@homelab"));
});

test("empty and filtered-empty states stay distinct and offer the permitted action", () => {
  const empty = render({ page: { items: [], total_size: 0 } });
  assert.match(empty, /No users yet/);
  const filtered = render({ page: { items: [], total_size: 3 }, navigation: { ...navigation, filter: "zz" } });
  assert.match(filtered, /No users match/);
  assert.match(filtered, /Clear filters/);
});

test("loading, failure and later pages keep their visible state", () => {
  const loading = render({ loading: true });
  assert.match(loading, /Loading users/);
  const failed = render({ failure: { title: "Couldn’t load users.", instruction: "Retry shortly.", requestId: "req-7" } });
  assert.match(failed, /Couldn’t load users\./);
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

test("A50 pins the create dialog's password hint and closing helper copy", () => {
  // The dialog's copy is exported so these strings stay pinned without a live dialog.
  assert.equal(createPasswordHint, "Use at least 12 characters.");
  assert.equal(
    createUserHelper("pim"),
    "pim can link SSO later in Profile. Add pim to a project to grant access.",
  );
  assert.equal(createUserHelper(""), "This user can link SSO later in Profile.");
  // A whitespace-only username is still empty: the helper stays neutral.
  assert.equal(createUserHelper("   "), "This user can link SSO later in Profile.");
});

test("A51 pins the reset drawer's account row and guidance copy", () => {
  const withSso = user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", {
    sign_in: { has_password: true, has_sso: true, sso_only: false },
  });
  const ssoOnly = user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10", {
    kind: "sso", sign_in: { has_password: true, has_sso: true, sso_only: true },
  });
  const noLocal = user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", {
    sign_in: { has_password: false, has_sso: false, sso_only: false },
  });
  assert.equal(resetAccountSummary(user("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01")), "tae · Local password");
  assert.equal(resetAccountSummary(withSso), "tae · Local password and Homelab SSO");
  // Accounts that cannot take a local password keep the SSO-required wording.
  assert.equal(resetAccountSummary(ssoOnly), "tae · SSO required");
  assert.equal(resetAccountSummary(noLocal), "tae · SSO required");
  assert.equal(
    resetPasswordGuidance(true),
    "Use at least 12 characters. Resetting the password ends other sessions. Homelab SSO stays connected.",
  );
  assert.equal(
    resetPasswordGuidance(false),
    "Use at least 12 characters. Resetting the password ends other sessions. This account has no SSO link.",
  );
});

