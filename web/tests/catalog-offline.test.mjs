import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alternateRelease, verifiedReleases } from "./fixtures/catalog-offline.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/catalog-offline.tsx"], bundle: true, jsx: "automatic",
  platform: "node", format: "esm", packages: "external", write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { CatalogOffline } = await import(source);
hooks.deregister();

const render = props => renderToStaticMarkup(createElement(CatalogOffline, {
  releases: verifiedReleases,
  installedImagesAvailable: true,
  refreshDenied: false,
  refreshPending: false,
  onRetry: () => assert.fail("Rendering A34 must not retry a refresh"),
  ...props,
}));

test("U15-A34 offers an explicit retry and identifies the verified snapshot", () => {
  const markup = render({ releases: [alternateRelease, ...verifiedReleases] });
  assert.match(markup, /role="alert">Catalog refresh failed/);
  assert.match(markup, /<time dateTime="2027-01-03T17:42:00.000Z">3 Jan 2027 at 17:42 UTC<\/time>/i);
  assert.match(markup, /Installed images are still available/);
  assert.match(markup, /<button[^>]+type="button"[^>]*><span[^>]*>Retry refresh/);
  assert.doesNotMatch(markup, /aria-disabled=/);
});

test("U15-A34 follows the owner's permission, pending state and missing data", () => {
  const denied = render({ releases: [], installedImagesAvailable: false, refreshDenied: true });
  assert.match(denied, /permission to refresh the catalog/);
  assert.doesNotMatch(denied, /<time|Installed images|<button/);
  assert.match(render({ refreshPending: true }), /<button[^>]+aria-disabled="true"/);
});
