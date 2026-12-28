import { Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({ entryPoints: ["app/admin/nodes/use-nodes.ts"], bundle: true, platform: "node", format: "esm", write: false });
const { draftOf, makePatch } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
const node = { preferred_control: true, leader_rank: 2, cpu_overcommit: 2 };
test("patches only changed control fields and separates CPU inheritance", () => {
  const draft = draftOf(node);
  assert.deepEqual(makePatch(node, { ...draft, leader_rank: "3", cpu_overcommit: "" }, "control"), { leader_rank: 3 });
  assert.deepEqual(makePatch(node, { ...draft, leader_rank: "3", cpu_overcommit: "" }, "cpu"), { cpu_overcommit: null });
  assert.deepEqual(makePatch(node, draft, "control"), {});
});
