// Renders the G14 profile view with synthetic inputs and asserts its visible states.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { meFixture } from "./contract.ts";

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
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/account/profile/\"; }\n", shortCircuit: true };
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
const { ProfileView } = await import("../app/account/profile/profile-view.tsx");
jsx.deregister();

const emptyPassword = { current: "", next: "", confirm: "" };
const navigation = { email: "tae@homelab.lan", timeZone: "Asia/Bangkok" };

function render(overrides = {}) {
  return renderToStaticMarkup(createElement(ProfileView, {
    me: meFixture,
    loading: false,
    failure: null,
    draft: { ...navigation },
    savePending: false,
    reviewNotice: false,
    passwordMode: { kind: "change", allowed: true },
    passwordDraft: { ...emptyPassword },
    passwordPending: false,
    invalidFocus: null,
    onEdit: () => {},
    onSave: () => {},
    onEditPassword: () => {},
    onChangePassword: () => {},
    onOpenPasswordSetup: () => {},
    onCancelPassword: () => {},
    onRefresh: () => {},
    onDismissReview: () => {},
    ...overrides,
  }));
}
const inputOf = (markup, id) => markup.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>'))?.[0] ?? "";
const selectOf = (markup, id) => markup.match(new RegExp('<select[^>]*id="' + id + '"[\\s\\S]*?</select>'))?.[0] ?? "";
const buttonOf = (markup, label) => markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)
  ?.find(button => button.includes(label)) ?? "";
const passwordDraft = (overrides = {}) => ({ ...emptyPassword, ...overrides });

test("the profile view renders the G14 identity, details and password cards", () => {
  const markup = render();
  assert.match(markup, /<h1>Profile<\/h1>/);
  assert.match(markup, /How others see you in Nephos\./);
  assert.match(markup, /<h2 id="profile-details-heading">Details<\/h2>/);
  assert.match(markup, /<h2 id="profile-password-heading" tabindex="-1">Change local password<\/h2>/);
  // initials("Tae") is a single letter, as the shared avatar helper computes it.
  assert.match(markup, /profile-avatar" aria-hidden="true">T</);
  const displayName = inputOf(markup, "profile-display-name");
  assert.match(displayName, /value="Tae"/);
  assert.match(displayName, /readOnly/i);
  const username = inputOf(markup, "profile-username");
  assert.match(username, /value="tae"/);
  assert.match(username, /disabled/);
  assert.match(markup, /Set by an admin\./);
  assert.match(inputOf(markup, "profile-email"), /value="tae@homelab.lan"/);
  assert.match(markup, /optional/);
  const zone = selectOf(markup, "profile-time-zone");
  assert.match(zone, /value="Asia\/Bangkok"/);
  assert.match(markup, /Asia\/Bangkok \(UTC\+7\)/);
  assert.match(markup, /Nephos stores times in UTC and shows them in this zone\./);
  assert.doesNotMatch(markup, /SSO accounts change their password with the provider\./);
  assert.match(markup, /Change picture/);
  assert.match(buttonOf(markup, ">Save<"), /data-variant="primary"/);
  assert.match(buttonOf(markup, ">Change password<"), /data-variant="default"/);
  // G18: Cancel sits beside the submit and stays inert while the draft is empty.
  assert.match(buttonOf(markup, ">Cancel<"), /aria-disabled="true"/);
  assert.ok(markup.indexOf(">Change password<") < markup.indexOf(">Cancel<"));
  // The confirmation only opens once a new password exists.
  assert.equal(inputOf(markup, "profile-confirm-password"), "");
});

test("the confirmation and its mismatch copy follow the password draft", () => {
  const opened = render({ passwordDraft: passwordDraft({ next: "synthetic-password-1" }) });
  assert.notEqual(inputOf(opened, "profile-confirm-password"), "");
  assert.match(opened, /Use at least 12 characters\. Changing your password ends other sessions\./);
  assert.doesNotMatch(buttonOf(opened, ">Cancel<"), /aria-disabled="true"/);
  const mismatch = render({
    passwordDraft: passwordDraft({ next: "synthetic-password-1", confirm: "synthetic-password-2" }),
    passwordErrors: { confirm: ["The confirmation does not match. Enter the new password again."] },
  });
  assert.match(mismatch, /The confirmation does not match\. Enter the new password again\./);
  assert.match(mismatch, /aria-invalid="true"/);
});

test("the setup fields follow the owner's verified entry state and require no current password", () => {
  const mode = { kind: "setup", providerLabel: "Workshop SSO", open: false };
  const entry = render({ passwordMode: mode });
  assert.match(buttonOf(entry, ">Set local password<"), /id="profile-password-entry"/);
  assert.equal(inputOf(entry, "profile-new-password"), "");
  const open = render({
    passwordMode: { ...mode, open: true },
    passwordErrors: { confirm: ["The confirmation does not match. Enter the new password again."] },
  });
  assert.match(open, /Workshop SSO verified/);
  assert.equal(inputOf(open, "profile-current-password"), "");
  assert.match(inputOf(open, "profile-new-password"), /type="password"/);
  assert.match(inputOf(open, "profile-confirm-password"), /aria-invalid="true"/);
  assert.match(buttonOf(open, ">Set password<"), /data-variant="primary"/);
  assert.ok(open.indexOf(">Cancel<") < open.indexOf(">Set password<"));

  const unavailable = render({ passwordMode: { kind: "unavailable", reason: "SSO is required." } });
  assert.match(unavailable, /SSO is required\./);
  assert.equal(inputOf(unavailable, "profile-new-password"), "");
});

test("one primary action leads: the password submit takes over while its form is filled", () => {
  const idle = render();
  assert.match(buttonOf(idle, ">Save<"), /data-variant="primary"/);
  assert.match(buttonOf(idle, ">Change password<"), /data-variant="default"/);
  const active = render({ passwordDraft: passwordDraft({ current: "current-1" }) });
  assert.match(buttonOf(active, ">Save<"), /data-variant="default"/);
  assert.match(buttonOf(active, ">Change password<"), /data-variant="primary"/);
});

test("changed fixtures follow the owner-provided password availability", () => {
  const sso = render({
    me: {
      ...meFixture,
      account: { ...meFixture.account, kind: "sso", display_name: "Mai Chen", email: null, time_zone: "Europe/Paris" },
    },
    draft: { email: "", timeZone: "Europe/Paris" },
    passwordMode: { kind: "change", allowed: false },
  });
  assert.match(sso, /value="Mai Chen"/);
  assert.match(inputOf(sso, "profile-email"), /value=""/);
  assert.match(selectOf(sso, "profile-time-zone"), /Europe\/Paris \(UTC\+1\)/);
  for (const id of ["profile-current-password", "profile-new-password"]) {
    assert.match(inputOf(sso, id), /disabled/);
  }
  assert.match(buttonOf(sso, ">Change password<"), /aria-disabled="true"/);
});

test("loading, failure and review states stay visible", () => {
  const loading = render({ loading: true, me: undefined });
  assert.match(loading, /Loading profile/);
  const failed = render({
    me: undefined,
    failure: { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId: "req-7" },
  });
  assert.match(failed, /Your session ended\./);
  assert.match(failed, /req-7/);
  assert.match(failed, /Retry/);
  const review = render({ reviewNotice: true });
  assert.match(review, /Your profile changed since you loaded this page\./);
  assert.match(review, /Review the refreshed values,/);
});
