// Checks U14-A61's typed rendering boundary with synthetic inputs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from "react-dom/server";
      import { DeleteRecipe } from "./app/admin/recipes/delete-recipe";
      export const render = props => renderToStaticMarkup(<DeleteRecipe {...props} />);
    `,
    resolveDir: ".",
    loader: "tsx",
  },
  platform: "node",
  format: "cjs",
  bundle: true,
  jsx: "automatic",
  write: false,
});
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
const { render } = module.exports;

const unexpectedAction = () => assert.fail("Rendering emitted an action");
const props = {
  target: { title: "Runtime tools" },
  impact: "Removed from the Orb picker.",
  notice: "",
  pending: false,
  review: false,
  onConfirm: unexpectedAction,
  onClose: unexpectedAction,
};

test("U14-A61 renders its target, impact and explicit controls", () => {
  const markup = render(props);
  assert.match(markup, /role="alertdialog"[^>]*aria-labelledby="([^"]+)" aria-describedby="([^"]+)"/);
  assert.match(markup, /Remove the Runtime tools recipe\?/);
  assert.match(markup, /Removed from the Orb picker\./);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, />Cancel<\/span>/);
  assert.match(markup, /data-variant="destructive"[^>]*><span class="button-label">Delete recipe<\/span>/);
  assert.doesNotMatch(markup, /aria-disabled="true"/);
});

test("U14-A61 renders refreshed data and disables confirmation when permission changes", () => {
  const markup = render({
    ...props,
    target: { title: "Archive tools", offered_versions: ["9", "8"], works_on: ["Fedora"] },
    impact: "Existing guests retain their software.",
    notice: "Review the current recipe.",
    blockedReason: "Administrator permission is required.",
    review: true,
  });
  assert.match(markup, /Remove the Archive tools recipe\?/);
  assert.match(markup, /Existing guests retain their software\./);
  assert.match(markup, /<dt>Offered versions<\/dt><dd>9, 8<\/dd>/);
  assert.match(markup, /<dt>Works on<\/dt><dd>Fedora<\/dd>/);
  assert.match(markup, /role="alert">Administrator permission is required\./);
  assert.match(markup, /<button(?=[^>]*aria-disabled="true")[^>]*data-variant="destructive"/);
});
