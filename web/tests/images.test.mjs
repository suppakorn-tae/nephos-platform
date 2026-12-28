import { Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({ entryPoints: ["app/admin/images/use-images.ts"], bundle: true, platform: "node", format: "esm", write: false });
const { joinImages } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
test("joins releases and images once, preserving standalone images", () => {
  const release = { id: "r" }; const image = { id: "i", release_id: "r" }; const custom = { id: "c" };
  assert.deepEqual(joinImages([release, release, { id: "other" }], [image, custom]), [{ release, image }, { release: { id: "other" } }, { image: custom }]);
});
