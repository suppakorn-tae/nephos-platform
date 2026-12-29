import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from "react-dom/server";
      import { AddRecipe } from "./app/admin/recipes/add-recipe";
      export const render = props => renderToStaticMarkup(<AddRecipe {...props} />);
    `,
    resolveDir: ".",
    loader: "tsx",
  },
  platform: "node",
  format: "cjs",
  bundle: true,
  jsx: "automatic",
  loader: { ".css": "empty" },
  write: false,
});
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
const { render } = module.exports;

test("A60 renders the supplied draft, errors and permission without emitting actions", () => {
  const unexpected = () => assert.fail("Rendering emitted an action");
  const props = {
    draft: { name: "runtime", title: "Runtime tools", file: "versions: [1]", vendor: "" },
    fields: {}, pending: false, canSubmit: true, notice: "",
    onEdit: unexpected, onSubmit: unexpected, onClose: unexpected,
  };
  const initial = render(props);
  assert.match(initial, /<dialog[^>]*aria-labelledby="add-recipe-title"/);
  assert.match(initial, /for="recipe-name">Name</);
  assert.match(initial, /for="recipe-title">Display name</);
  assert.match(initial, /for="recipe-file">Recipe file</);
  assert.match(initial, /for="recipe-vendor">Suggested PCI vendor \(optional\)</);
  assert.match(initial, /id="recipe-name"[^>]*value="runtime"/);
  assert.match(initial, /id="recipe-title"[^>]*value="Runtime tools"/);
  assert.match(initial, /<textarea[^>]*id="recipe-file"[^>]*>versions: \[1\]<\/textarea>/);
  assert.match(initial, /<button[^>]*>.*button-label">Cancel</s);
  assert.match(initial, /<button type="submit"/);

  const rejected = render({
    ...props,
    canSubmit: false,
    draft: { name: "accelerator-tools", title: "Accelerator tools", file: "versions: [2]", vendor: "1002" },
    notice: "Permission changed.",
    fields: { file: ["Check the version list."] },
  });
  assert.match(rejected, /id="recipe-name"[^>]*value="accelerator-tools"/);
  assert.match(rejected, /id="recipe-title"[^>]*value="Accelerator tools"/);
  assert.match(rejected, /id="recipe-vendor"[^>]*value="1002"/);
  assert.match(rejected, /aria-invalid="true" aria-describedby="recipe-file-error"[^>]*>versions: \[2\]/);
  assert.match(rejected, /role="alert">Permission changed\./);
  assert.match(rejected, /Check the version list\./);
  assert.match(rejected, /<button disabled="" type="submit"/);
});
