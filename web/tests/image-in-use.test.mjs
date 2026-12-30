// Verifies the A32 image in use drawer renders from typed owner inputs without submitting.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cedar, debianImage, ubuntuImage } from "./fixtures/disable-image.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/image-in-use.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { ImageInUse } = await import(source);
hooks.deregister();

const unexpected = () => assert.fail("Rendering A32 must not submit or dismiss");
const render = props => renderToStaticMarkup(createElement(ImageInUse, {
  image: ubuntuImage, onClose: unexpected, onDelete: unexpected, ...props,
}));

test("U16-A32 shows the selected image impact and only dismissal while linked", () => {
  const markup = render({
    image: { ...ubuntuImage, usage_by_node: [
      { node: ubuntuImage.node, orbs: 11 }, { node: cedar, orbs: 1 },
    ] },
  });
  assert.match(markup, /Cannot delete this image/);
  assert.match(markup, /Ubuntu Server 24\.04 LTS/);
  assert.match(markup, /12 Orbs still have disks linked to this image/);
  assert.match(markup, /<dt>forge-1<\/dt><dd>11 Orbs<\/dd><dt>cedar<\/dt><dd>1 Orb<\/dd>/);
  assert.match(markup, /Dismiss image deletion/);
  assert.match(markup, />Close<\/span>/);
  assert.doesNotMatch(markup, /<input|type="submit"/);
});

test("U16-A32 follows alternate usage and handles unavailable data or an owner failure", () => {
  const markup = render({
    image: { ...debianImage, linked_orbs: 1, usage_by_node: [] },
    state: { imageId: debianImage.id, kind: "failure", message: "Could not refresh image usage." },
  });
  assert.match(markup, /Debian 13/);
  assert.match(markup, /1 Orb still has a disk/);
  assert.match(markup, /Usage by node is unavailable/);
  assert.match(markup, /role="alert">Could not refresh image usage/);
  assert.match(render({ image: undefined }), /Image unavailable/);
});

test("U16-A32 requires a fresh exact confirmation when the owner reports zero references", () => {
  const image = { ...debianImage, linked_orbs: 0, usage_by_node: [] };
  const markup = render({ image, state: { imageId: image.id, kind: "review" } });
  assert.match(markup, /Review the updated impact/);
  assert.match(markup, /Type Debian to confirm/);
  assert.match(markup, /<input[^>]*value=""/);
  assert.match(markup, /<button(?=[^>]*type="submit")(?=[^>]*\bdisabled="")[^>]*>/);
  assert.doesNotMatch(render({ image, onDelete: undefined }), /type="submit"/);
  assert.doesNotMatch(render({ image, state: { imageId: image.id, kind: "refreshing" } }), /type="submit"/);
  assert.doesNotMatch(render({ image: { ...image, etag: undefined } }), /type="submit"/);
});
