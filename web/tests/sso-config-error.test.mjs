// Exercises the A54 drawer rendering with typed fixtures and inert callbacks.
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
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { SsoConfigError } = await import("../app/admin/sign-in/sso-config-error.tsx");
jsx.deregister();

const saved = {
  enabled: true,
  issuer: "https://idm.homelab.lan/oauth2/openid/nephos",
  client_id: "nephos",
  client_secret_set: true,
  button_label: "Sign in with Homelab SSO",
  etag: '"sso-1"',
};
const inert = () => assert.fail("Rendering A54 must not perform an action");

function render(config) {
  return renderToStaticMarkup(createElement(SsoConfigError, {
    config, onClose: inert, onEdit: inert,
  }));
}

test("the drawer names the provider, mirrors the saved configuration and keeps the copy", () => {
  const markup = render(saved);

  assert.match(markup, /SSO configuration error/);
  assert.match(markup, /Single sign-on/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /<dt>Provider<\/dt><dd data-strong="true">Homelab SSO<\/dd>/);
  assert.match(markup, /<dt>Issuer<\/dt><dd>https:\/\/idm\.homelab\.lan\/oauth2\/openid\/nephos<\/dd>/);
  assert.match(markup, /<dt>Client ID<\/dt><dd>nephos<\/dd>/);
  assert.match(markup, /Required settings missing/);
  assert.match(markup, /Enter the HTTPS issuer URL and client credentials before enabling SSO\./);
  assert.match(markup, /Local sign-in remains available\./);
  assert.match(markup, />Close</);
  assert.match(markup, />Edit SSO settings</);
  assert.match(markup, /aria-label="Close"/);
});

test("missing saved values render as Missing and the provider follows its inputs", () => {
  const markup = render({ enabled: true, issuer: null, client_id: null, client_secret_set: false });

  assert.match(markup, /<dt>Issuer<\/dt><dd>Missing<\/dd>/);
  assert.match(markup, /<dt>Client ID<\/dt><dd>Missing<\/dd>/);
  assert.match(markup, /<dd data-strong="true">SSO provider<\/dd>/);
});

test("the provider row strips the button verb and falls back to the issuer host", () => {
  const label = render({ ...saved, button_label: "Continue with Lab ID" });
  assert.match(label, /<dd data-strong="true">Lab ID<\/dd>/);
  const host = render({ ...saved, button_label: null, issuer: "https://idm.homelab.lan/oauth2" });
  assert.match(host, /<dd data-strong="true">idm\.homelab\.lan<\/dd>/);
});
