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

const dialogBuild = await build({ entryPoints: ["app/admin/images/enable-image.tsx"], bundle: true, platform: "node", format: "esm", write: false, loader: { ".css": "empty" } });
const { destinationNodeId, formatSpace } = await import(`data:text/javascript;base64,${Buffer.from(dialogBuild.outputFiles[0].text).toString("base64")}`);
test("destination mapping and storage quantities", () => {
  assert.equal(destinationNodeId({ location: "nas", node: null }), undefined);
  assert.equal(destinationNodeId({ location: "node", node: { id: "node-1" } }), "node-1");
  assert.equal(formatSpace(2147483648), "2 GiB free");
  assert.equal(formatSpace(), "Free space unavailable");
});
