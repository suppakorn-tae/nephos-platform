import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { debianImage, ubuntuImage } from "./fixtures/disable-image.mjs";

const bundle = await build({
  entryPoints: ["app/admin/images/delete-image.tsx"],
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { DeleteImage } = await import(source);
hooks.deregister();

const image = { ...ubuntuImage, name: "ubuntu-22.04", version: "22.04 LTS", enabled: false, linked_orbs: 0,
  usage_by_node: [], size_bytes: 598 * 1048576 };
const unexpected = () => assert.fail("Rendering A33 must not submit or dismiss");
const render = props => renderToStaticMarkup(createElement(DeleteImage, {
  image, onClose: unexpected, onDelete: unexpected, ...props,
}));

test("U16-A33 shows the selected version, impact and an empty confirmation", () => {
  const markup = render({ displayName: "Ubuntu Server", canRedownload: true });
  assert.match(markup, /Delete Ubuntu Server 22\.04 LTS\?/);
  assert.match(markup, /This removes the 598 MiB original from forge-1\. No disks use this version\. You can download it again from the catalog\./);
  assert.match(markup, /Type ubuntu-22\.04 to confirm/);
  assert.match(markup, /<input[^>]*placeholder="Enter the image name"[^>]*value=""/);
  assert.match(markup, /<button(?=[^>]*type="submit")(?=[^>]*\bdisabled="")[^>]*>/);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, />Cancel<\/span>/);

  const alternate = render({ image: { ...debianImage, name: "lab-image", linked_orbs: 0 } });
  assert.match(alternate, /Delete lab-image 13\?/);
  assert.match(alternate, /402 MiB original from the shared image library/);
  assert.doesNotMatch(alternate, /download it again/);
  assert.match(render({ image: { ...image, original_available: false } }), /The original is unavailable/);
  assert.match(render({ image: { ...image, node: null } }), /Its storage location is unavailable/);
});

test("U16-A33 gates the confirmation on current permission, impact, and version", () => {
  for (const props of [{ onDelete: undefined }, { image: { ...image, etag: undefined } }, { image: ubuntuImage }]) {
    const markup = render(props);
    assert.match(markup, /role="alert">Deletion is unavailable/);
    assert.doesNotMatch(markup, /type="submit"/);
  }
  for (const kind of ["pending", "refreshing"]) {
    assert.doesNotMatch(render({ state: { imageId: image.id, kind } }), /type="submit"/);
  }
  assert.match(render({ state: { imageId: image.id, kind: "review" } }), /Review the updated impact/);
  const failure = { kind: "failure", message: "Could not refresh image usage." };
  assert.match(render({ state: { ...failure, imageId: image.id } }), /role="alert">Could not refresh image usage/);
  assert.doesNotMatch(render({ state: { ...failure, imageId: debianImage.id } }), /Could not refresh image usage/);
});
