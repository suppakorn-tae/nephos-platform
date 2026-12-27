// Checks A52's identity, impact, controls and recovery copy without submitting.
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
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { DisableAccount } = await import("../app/admin/users/disable-account.tsx");
jsx.deregister();

const user = { display_name: "Lin", username: "lin@ops", is_admin: true };
const inert = () => assert.fail("Rendering A52 must not submit or close the drawer");

function render(overrides = {}) {
  return renderToStaticMarkup(createElement(DisableAccount, {
    user, kindLabel: "SSO", pending: false, onCancel: inert, onSubmit: inert, ...overrides,
  }));
}

test("identifies the selected account and gives a single destructive action", () => {
  const markup = render();
  assert.match(markup, /role="alertdialog"/);
  assert.match(markup, /Disable Lin\?/);
  assert.match(markup, /<dt>Username<\/dt><dd>lin@ops<\/dd>/);
  assert.match(markup, /<dt>Role<\/dt><dd>Administrator<\/dd>/);
  assert.match(markup, /<dt>Account type<\/dt><dd>SSO<\/dd>/);
  assert.match(markup, /blocks both password and SSO sign-in and ends every current session/);
  assert.match(markup, /<button[^>]*type="submit"[^>]*data-variant="destructive"[^>]*><span[^>]*>Disable account/);
  assert.match(markup, />Cancel<\/span>/);
  assert.equal((markup.match(/type="submit"/g) ?? []).length, 1);
});

test("shows refreshed identity and prevents submission when recovery cannot supply a current row", () => {
  const review = render({ user: { display_name: "Sam", username: "sam", is_admin: false },
    kindLabel: "Local", recovery: "stale" });
  assert.match(review, /Disable Sam\?/);
  assert.match(review, /<dt>Role<\/dt><dd>User<\/dd>/);
  assert.match(review, /Review the change, then retry/);
  assert.match(render({ recovery: "refresh-failed", messages: ["Couldn’t refresh this account."] }),
    /role="alert"><p>Couldn’t refresh this account\.<\/p>/);
  for (const state of [{ pending: true }, { recovery: "refresh-failed" }, { user: { ...user, disabled: true } }]) {
    assert.match(render(state), /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")[^>]*>/);
  }
});
