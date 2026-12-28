import { Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({ entryPoints: ["app/admin/recipes/use-recipes.ts"], bundle: true, platform: "node", format: "esm", write: false });
const { validate } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
test("create validates names, file and optional PCI vendor", () => {
  assert.deepEqual(validate({ name: "my-recipe", title: "My recipe", file: "versions: []", vendor: "10de" }), {});
  assert.deepEqual(Object.keys(validate({ name: "Bad_name", title: "", file: "", vendor: "10DE" })), ["name", "title", "file", "vendor"]);
});
