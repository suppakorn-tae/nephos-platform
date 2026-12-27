// Exercises the O15 project write bindings against synthetic replies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../data/client.ts";
import { listProjectsFixture } from "./contract.ts";

const project = listProjectsFixture.output.items[0];

test("updateProject sends a merge patch with If-Match and keeps the reply tag", async () => {
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/projects/" + project.id);
    assert.equal(options.method, "PATCH");
    assert.equal(options.headers["Content-Type"], "application/merge-patch+json");
    assert.equal(options.headers["If-Match"], '"project-1"');
    assert.deepEqual(JSON.parse(options.body), { name: "observatory" });
    return globalThis.Response.json({ ...project, name: "observatory" }, { headers: { ETag: '"project-2"' } });
  });
  const saved = await api.updateProject({ project: project.id, etag: '"project-1"', name: "observatory" });
  assert.equal(saved.name, "observatory");
  assert.equal(saved.etag, '"project-2"');
});

test("deleteProject sends one conditional DELETE and surfaces the empty-project refusal", async () => {
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/projects/" + project.id);
    assert.equal(options.method, "DELETE");
    assert.equal(options.headers["If-Match"], '"project-2"');
    return new globalThis.Response(null, { status: 204 });
  });
  assert.equal(await api.deleteProject({ project: project.id, etag: '"project-2"' }), undefined);

  const refused = createClient(async () => globalThis.Response.json(
    { status: 409, title: "Conflict", code: "CONFLICT", detail: "PROJECT_NOT_EMPTY" },
    { status: 409, headers: { "Content-Type": "application/problem+json" } }));
  await assert.rejects(refused.deleteProject({ project: project.id }), { status: 409 });

  const stale = createClient(async () => globalThis.Response.json(
    { status: 412, title: "Precondition Failed", code: "FAILED_PRECONDITION" },
    { status: 412, headers: { "Content-Type": "application/problem+json" } }));
  await assert.rejects(stale.updateProject({ project: project.id, etag: '"old"', description: "x" }), { status: 412 });
});
