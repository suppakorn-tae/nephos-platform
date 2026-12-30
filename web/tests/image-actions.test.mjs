// Checks U16-A35's initial markup and the owner-supplied commands.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { debianImage, ubuntuImage } from "./fixtures/disable-image.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/image-actions.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { ImageActions } = await import(source);
hooks.deregister();

function render(image, permitted) {
  return renderToStaticMarkup(createElement(ImageActions, {
    image, permitted, onOpen: () => assert.fail("Rendering must not open the menu"),
    onAction: () => assert.fail("Rendering must not request an action"),
  }));
}

test("U16-A35 renders a closed row menu for the supplied version", () => {
  const markup = render(ubuntuImage, { disable: true, delete: true });
  assert.match(markup, /aria-label="Actions for Ubuntu Server 24\.04 LTS" aria-haspopup="menu" aria-expanded="false"/);
  assert.match(markup, /aria-label="Image actions for Ubuntu Server 24\.04 LTS" role="menu" popover="manual"/);
  assert.match(markup, /role="menuitem"[^>]*data-command="disable"[^>]*>.*Disable version/);
  assert.match(markup, /role="menuitem"[^>]*data-command="delete"[^>]*>.*Delete image/);
  assert.doesNotMatch(markup, /aria-disabled="true"/);
});

test("U16-A35 reflects a new selection and independent owner permissions", () => {
  const markup = render({ ...debianImage, version: undefined }, { disable: false, delete: true });
  assert.match(markup, /aria-label="Actions for Debian"/);
  assert.match(markup, /data-command="disable"[^>]*aria-disabled="true"/);
  assert.doesNotMatch(markup, /data-command="delete"[^>]*aria-disabled="true"/);
  assert.match(render(debianImage, { disable: false, delete: false }),
    /aria-label="Actions for Debian 13"[^>]*aria-disabled="true"/);
});
