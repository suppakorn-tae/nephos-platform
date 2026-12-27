// Verifies A10's schema defaults, input bounds, patch conversion and Settings client contract.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { URL } from "node:url";
import { transformSync } from "esbuild";
import { ApiError, createClient } from "../data/client.ts";

// The exported helpers share a module with the React owner, which imports the toast UI.
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { changedPlacement, parsePlacementField, placementDefaults } = await import("../app/admin/placement/use-placement.ts");
hooks.deregister();

test("defaults match the placement schema and an empty draft has nothing to save", () => {
  assert.deepEqual(placementDefaults, {
    cpu_overcommit: 1.5, disk_overcommit: 2, host_reserve_millivcpu: 500,
    host_reserve_base_mib: 1024, host_reserve_per_vm_mib: 50, live_growth_factor: 2,
    control_plane_cpu_weight: 300, system_cpu_weight: 200, workload_cpu_weight: 100,
  });
  assert.deepEqual(changedPlacement(placementDefaults, {}), {});
  assert.deepEqual(changedPlacement(placementDefaults, {
    cpu_overcommit: "1.50", disk_overcommit: "2.25", host_reserve_millivcpu: ".001",
    host_reserve_base_mib: "1.0009765625", host_reserve_per_vm_mib: "50",
  }), { disk_overcommit: 2.25, host_reserve_millivcpu: 1, host_reserve_base_mib: 1025 });
  assert.equal(changedPlacement(placementDefaults, { cpu_overcommit: "0.99" }), undefined);
});

test("weights accept only whole numbers in range and factors start at one", () => {
  for (const field of ["cpu_overcommit", "disk_overcommit", "live_growth_factor"]) {
    for (const value of ["1", "1.25", "100"]) assert.equal(parsePlacementField(field, value).error, undefined);
    for (const value of ["0.99", "0", "", "Infinity"]) assert.ok(parsePlacementField(field, value).error);
  }
  for (const field of ["control_plane_cpu_weight", "system_cpu_weight", "workload_cpu_weight"]) {
    for (const value of ["1", "10000"]) assert.equal(parsePlacementField(field, value).error, undefined);
    for (const value of ["0", "10001", "1.25"]) assert.ok(parsePlacementField(field, value).error);
  }
  assert.deepEqual(parsePlacementField("host_reserve_millivcpu", "0"), { value: 0, error: undefined });
  assert.ok(parsePlacementField("host_reserve_millivcpu", "0.0001").error);
  assert.ok(parsePlacementField("host_reserve_base_mib", "1.1").error);
});

test("Settings gets its tag from the header and PATCH sends only the merge patch", async () => {
  const calls = [];
  const api = createClient(async (url, options) => {
    calls.push({ url, ...options });
    const headers = { ETag: options.method === "GET" ? '"current"' : '"next"' };
    return globalThis.Response.json({ etag: '"body-tag"', placement: { cpu_overcommit: 1.75 } }, { headers });
  });
  const settings = await api.getSettings();
  assert.equal(settings.etag, '"current"');
  assert.equal(settings.placement.cpu_overcommit, 1.75);
  const saved = await api.updateSettings({ etag: settings.etag, placement: { disk_overcommit: 3 } });
  assert.equal(saved.etag, '"next"');
  assert.deepEqual(calls.map(call => [call.url, call.method]), [
    ["/api/v1/admin/settings", "GET"], ["/api/v1/admin/settings", "PATCH"],
  ]);
  assert.deepEqual(calls[1].headers, {
    "Content-Type": "application/merge-patch+json", "If-Match": '"current"',
  });
  assert.deepEqual(JSON.parse(calls[1].body), { placement: { disk_overcommit: 3 } });
});

test("Settings exposes 412 and 422 as ApiError and rejects malformed placement reads", async () => {
  const violation = { code: "invalid", field: "/placement/cpu_overcommit", message: "Choose another ratio." };
  for (const status of [412, 422]) {
    const api = createClient(async () => new globalThis.Response(JSON.stringify({ violations: status === 422 ? [violation] : [] }), {
      status, headers: { "Content-Type": "application/problem+json", "X-Request-Id": "settings-test" },
    }));
    await assert.rejects(api.updateSettings({ etag: '"old"', placement: { cpu_overcommit: 1.75 } }), error => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, status);
      assert.equal(error.requestId, "settings-test");
      assert.deepEqual(error.violations, status === 422 ? [{ field: violation.field, message: violation.message }] : []);
      return true;
    });
  }
  const api = createClient(async () => globalThis.Response.json({ placement: { cpu_overcommit: "1.5" } }));
  await assert.rejects(api.getSettings(), error => error instanceof ApiError && error.status === 0);
});
