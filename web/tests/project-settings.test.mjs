// Checks O15’s merge patch, resource guard and missing client read binding.
import assert from "node:assert/strict";
import { test } from "node:test";
import { projectDeleteState, projectPatch } from "../app/project/settings/use-project-settings.ts";
import { createClient } from "../data/client.ts";
import { listProjectsFixture } from "./contract.ts";

const project = listProjectsFixture.output.items[0];
const counts = { orbs: { total: 0 }, volumes: { total: 0 }, vpcs: { total: 0 }, backups: { total: 0 } };

test("the delete guard lists only the observed nonzero resource totals", () => {
  assert.deepEqual(projectDeleteState("ml", { ...counts, orbs: { total: 6 }, vpcs: { total: 3 } }),
    { allowed: false, message: "ml still has 6 Orbs and 3 VPCs." });
  assert.deepEqual(projectDeleteState("training", { orbs: { total: 1 }, volumes: { total: 2 },
    vpcs: { total: 1 }, backups: { total: 3 } }),
    { allowed: false, message: "training still has 1 Orb, 2 volumes, 1 VPC, and 3 backups." });
  assert.equal(projectDeleteState("scratch", { ...counts, volumes: { total: 1 } }).message, "scratch still has 1 volume.");
  assert.equal(projectDeleteState("scratch", { ...counts, backups: { total: 1 } }).message, "scratch still has 1 backup.");
});

test("the delete guard requires observed zeroes for all four resources", () => {
  assert.deepEqual(projectDeleteState("scratch", { ...counts, alerts: { total: 8 } }),
    { allowed: true, message: "scratch is empty." });
  assert.deepEqual(projectDeleteState("scratch", { ...counts, vpcs: undefined }),
    { allowed: false, message: "Project resource counts are unavailable." });
  assert.deepEqual(projectDeleteState("scratch", {}),
    { allowed: false, message: "Project resource counts are unavailable." });
  assert.deepEqual(projectDeleteState("scratch", { orbs: { total: 1 } }),
    { allowed: false, message: "scratch still has 1 Orb." });
});

test("the empty guard includes a known project limit with correct grammar", () => {
  assert.equal(projectDeleteState("scratch", counts, 5).message, "scratch is empty. Deleting it frees one of your 5 projects.");
  assert.equal(projectDeleteState("scratch", counts, 1).message, "scratch is empty. Deleting it frees one of your 1 project.");
  assert.equal(projectDeleteState("scratch", counts, null).message, "scratch is empty.");
});

test("the patch omits untouched fields and clears a description with null", () => {
  const saved = { name: "scratch", description: "Run experiments" };
  assert.deepEqual(projectPatch(saved, { name: saved.name, description: saved.description }), {});
  assert.deepEqual(projectPatch(saved, { name: "lab" }), { name: "lab" });
  assert.deepEqual(projectPatch(saved, { description: "" }), { description: null });
  assert.deepEqual(projectPatch({ name: "scratch", description: null }, { description: "" }), {});
  assert.deepEqual(projectPatch(saved, { name: "lab", description: "First line\nSecond line" }),
    { name: "lab", description: "First line\nSecond line" });
});

test("getProject reads the scoped resource and prefers its ETag header", async () => {
  const controller = new globalThis.AbortController();
  const api = createClient(async (url, options) => {
    assert.equal(url, `/api/v1/projects/${project.id}`);
    assert.equal(options.method, "GET");
    assert.equal(options.signal, controller.signal);
    return globalThis.Response.json({ ...project, etag: '"body-tag"' }, { headers: { ETag: '"header-tag"' } });
  });
  assert.deepEqual(await api.getProject({ project: project.id }, controller.signal), { ...project, etag: '"header-tag"' });
  const invalid = createClient(async () => globalThis.Response.json({ id: project.id }));
  await assert.rejects(invalid.getProject({ project: project.id }), { status: 0 });
});
