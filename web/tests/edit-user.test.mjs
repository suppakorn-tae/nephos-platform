// Checks the A12 view's typed account, quota and access states without issuing requests.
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
const { EditUserView } = await import("../app/admin/users/_edit-user/edit-user-view.tsx");
jsx.deregister();

const user = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b44",
  kind: "local",
  username: "lin",
  display_name: "Lin",
  created_at: "2026-10-02T09:00:00Z",
  is_admin: true,
  sign_in: { has_password: true, has_sso: true, sso_only: false },
  projects_created: 4,
  max_projects: 3,
  over_limit: true,
};
const inert = () => assert.fail("Rendering A12 must not perform an action");
function render(overrides = {}) {
  return renderToStaticMarkup(createElement(EditUserView, {
    name: user.display_name, user, defaultLimit: 5, sso: { enabled: true },
    pending: false, needsReview: false, needsRefresh: false,
    onClose: inert, onRetry: inert, onSave: inert, onResetPassword: inert,
    ...overrides,
  }));
}

test("uses the account summary, project usage and active sign-in methods", () => {
  const markup = render();
  assert.match(markup, /Edit Lin/);
  assert.match(markup, /lin · Created <time[^>]*>2 Oct 2026<\/time>/);
  assert.match(markup, /id="edit-user-limit"[^>]*value="3"/);
  assert.match(markup, /Empty: use the default, 5\. Lin has created 4\./);
  assert.match(markup, /Lin keeps all 4 projects\. They can’t create one until under 3\./);
  assert.match(markup, /role="switch"[^>]*aria-checked="true"[^>]*>.*?<\/button>(?:<input[^>]*>)?Admin/);
  assert.match(markup, /Local password/);
  assert.match(markup, />SSO<\/span>/);
  assert.match(markup, /<span class="button-label">Disable account/);
  assert.match(markup, /<span class="button-label">Reset password/);
});

test("applies a changed cluster default and restricts sign-in actions using the new account signals", () => {
  const markup = render({
    defaultLimit: null,
    user: {
      ...user, display_name: "Nok", username: "nok", kind: "sso", is_admin: false,
      disabled: true, max_projects: null, projects_created: 8, over_limit: false,
      sign_in: { has_password: true, has_sso: true, sso_only: true },
    },
  });
  assert.match(markup, /Edit Nok/);
  assert.match(markup, /id="edit-user-limit"[^>]*value=""/);
  assert.match(markup, /system default of no limit\. Nok has created 8\./);
  assert.doesNotMatch(markup, /will be over the limit/);
  assert.match(markup, />SSO required<\/span>/);
  assert.match(markup, /<button disabled=""[^>]*><span class="button-label">Reset password/);
  assert.match(markup, /Enable account/);
});

test("provides read recovery and renders the server's policy violations", () => {
  const refused = render({
    saveFailure: { message: "Couldn’t save the user.", requestId: "req-12", violations: [
      { field: "sso_only", message: "Keep a password-capable administrator." },
      { field: "/max_projects", message: "Choose a supported project limit." },
    ] },
  });
  assert.match(refused, /Keep a password-capable administrator\./);
  assert.match(refused, /Choose a supported project limit\./);
  assert.match(refused, /<code>req-12<\/code>/);
  assert.match(render({ user: undefined }), /Loading user…/);
  const unavailable = render({ user: undefined, readFailure: { message: "This user is no longer available." } });
  assert.match(unavailable, /This user is no longer available\./);
  assert.match(unavailable, />Retry<\/span>/);
  assert.doesNotMatch(unavailable, /edit-user-limit/);
});
