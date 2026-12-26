// Checks O11 markup independently of its API owner and the O10 route.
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
const { AddMemberView } = await import("../app/project/members/add-member/add-member-view.tsx");
jsx.deregister();

function render(props) {
  const noop = () => {};
  return renderToStaticMarkup(createElement(AddMemberView, {
    projectName: "research", query: "", role: "member", search: { loading: false },
    pending: false, canEdit: true, canSubmit: false, changeQuery: noop, selectAccount: noop, changeRole: noop,
    submit: noop, loadMore: noop, onCancel: noop, ...props,
  }));
}

test("renders the selected person, supplied role and each origin from the result list", () => {
  const account = { id: "person-1", display_name: "Ari", username: "ari@example.test", kind: "sso" };
  const local = { id: "person-2", display_name: "Jo", username: "jo", kind: "local" };
  const html = render({
    projectName: "studio", query: "ari", account, role: "viewer", canSubmit: true,
    search: { loading: false, page: { items: [account, local], total_size: 2 } },
  });
  assert.match(html, /Add member to studio/);
  assert.match(html, /aria-pressed="true"[^>]*>.*Ari.*ari@example.test · SSO/);
  assert.match(html, /jo · Local/);
  assert.match(html, /checked="" value="viewer"/);
  assert.match(html, /Can also manage people and quotas\./);
  assert.match(html, /Creates and uses resources\./);
  assert.match(html, /Read only\./);
  assert.match(html, /Not listed\?/);
  assert.match(html, />Cancel</);
  assert.match(html, /type="submit"[^>]*>.*>Add member</);
});

test("keeps submission unavailable with no selection and shows empty and error feedback", () => {
  assert.match(render({}), /aria-disabled="true" type="submit"/);
  assert.match(render({ search: { loading: false, page: { items: [], total_size: 0 } } }), /No accounts match/);
  assert.match(render({ search: { loading: false, error: { requestId: "search-01" } } }), /Request ID <code>search-01/);
  assert.match(render({ failure: { person: ["This account is already a member of the project."] } }),
    /aria-invalid="true"[^>]*>.*This account is already a member/);
});
