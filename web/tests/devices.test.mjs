import { Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({ entryPoints: ["app/admin/devices/use-devices.ts"], bundle: true, platform: "node", format: "esm", write: false });
const { draftFor, changes, attachedRefusal } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
const device = { state: "assigned", project: { id: "p", name: "Project" } };
test("assignment patch includes only changed fields, including explicit null", () => {
  assert.deepEqual(changes(device, draftFor(device)), {});
  assert.deepEqual(changes(device, { assignable: true, project_id: "" }), { project_id: null });
  assert.deepEqual(changes(device, { assignable: false, project_id: "p" }), { assignable: false });
});
test("attached devices cannot be unassigned or unmarked", () => {
  const attached = { ...device, state: "attached" };
  assert.equal(attachedRefusal(attached, { assignable: true, project_id: "" }), true);
  assert.equal(attachedRefusal(attached, { assignable: true, project_id: "another-project" }), true);
  assert.equal(attachedRefusal(attached, { assignable: false, project_id: "p" }), true);
  assert.equal(attachedRefusal(attached, draftFor(attached)), false);
});
