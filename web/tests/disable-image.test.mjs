// Verifies the A31 disable confirmation renders from typed owner inputs without submitting.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: ["app/admin/images/disable-image.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { DisableImage } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering A31 must not submit or close the dialog");
const target = { name: "Ubuntu Server", version: "24.04 LTS", linkedOrbs: 12, storage: "forge-1" };
const render = props => renderToStaticMarkup(createElement(DisableImage, {
  target, permitted: true, pending: false, onCancel: unexpected, onDisable: unexpected, ...props,
}));
const primaryButton = markup => markup.match(/<button[^>]*data-variant="primary"[^>]*>[\s\S]*?<\/button>/)?.[0];

test("A31 renders the selected target, its impact and explicit actions", () => {
  const markup = render();
  assert.match(markup, /role="alertdialog"/);
  assert.match(markup, /aria-labelledby="[^"]+" aria-describedby="[^"]+"/);
  assert.match(markup, /Disable Ubuntu Server 24\.04 LTS\?/);
  assert.match(markup, /This version will disappear from the image picker\. The 12 Orbs using it will keep running\./);
  assert.match(markup, /The original stays on forge-1\. You can enable it again without downloading another copy\./);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, />Cancel<\/span>/);
  assert.ok(primaryButton(markup), "the confirm action keeps the primary style");
  assert.match(primaryButton(markup), />Disable image<\/span>/);
  assert.doesNotMatch(markup, /disabled/);
});

test("A31 follows changed fixture values for counts, storage and identity", () => {
  const one = render({ target: { name: "Debian", version: "13", linkedOrbs: 1, storage: "Shared image library" } });
  assert.match(one, /Disable Debian 13\?/);
  assert.match(one, /The 1 Orb using it will keep running\./);
  assert.match(one, /The original stays on Shared image library\./);

  const zero = render({ target: { name: "Alpine Linux", version: "3.22", linkedOrbs: 0 } });
  assert.match(zero, /Disable Alpine Linux 3\.22\?/);
  assert.match(zero, /No Orbs use it yet\./);
  assert.doesNotMatch(zero, /The original stays on/);
  assert.match(zero, /You can enable it again without downloading another copy\./);

  const unknown = render({ target: { name: "Fedora Cloud" } });
  assert.match(unknown, /Disable Fedora Cloud\?/);
  assert.match(unknown, /This version will disappear from the image picker\./);
  assert.doesNotMatch(unknown, /Orbs using it/);
});

test("A31 shows the 412 review, failures and the denied confirmation from props", () => {
  const review = render({ review: true });
  assert.match(review, /This image changed since you opened this dialog\. Review the updated impact, then disable it again to retry\./);
  assert.match(review, /data-tone="warning"/);
  assert.ok(primaryButton(review), "an explicit retry stays available after a conflict");

  const failure = render({ failure: "Could not disable image: HTTP 503." });
  assert.match(failure, /Could not disable image: HTTP 503\./);
  assert.match(failure, /role="alert"/);

  const denied = render({ permitted: false });
  assert.match(denied, /Only administrators can disable images\./);
  assert.doesNotMatch(denied, /Disable image/);
  assert.equal(primaryButton(denied), undefined, "a denied caller cannot submit the disable");
});

test("A31 holds the action pending while keeping cancel dismissible", () => {
  const markup = render({ pending: true });
  const primary = primaryButton(markup);
  assert.ok(primary);
  assert.match(primary, /aria-disabled="true"/);
  assert.match(primary, /aria-busy="true"/);
  assert.match(primary, /Disabling…/);
});
