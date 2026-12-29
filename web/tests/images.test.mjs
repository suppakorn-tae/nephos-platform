import { Blob, Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { ApiError, createClient } from "../data/client.ts";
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

test("image import rejects unusable create and upload replies", async () => {
  const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
  const operation = { id, kind: "image.create", state: "queued", target: { type: "image", id }, steps: [],
    created_by: { name: "Lab Admin" }, created_at: "2026-12-26T12:00:00Z" };
  const client = createClient(async (_url, { method }) => globalThis.Response.json(
    method === "POST" ? { operation, resource: { name: "Lab image" } } : { id, state: "queued" },
    { status: 202 },
  ));
  const invalid = error => error instanceof ApiError && error.status === 0;
  await assert.rejects(client.createImage({ name: "Lab image", location: "nas" }), invalid);
  await assert.rejects(client.uploadImageFile({ image: id }, new Blob(["image"])), invalid);
});
