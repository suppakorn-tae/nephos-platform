// Verifies A9 defaults, writable-field selection, conversions and error projection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { URL } from "node:url";
import { transformSync } from "esbuild";
import { ApiError } from "../data/client.ts";

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { changesTo, clusterDefaults, clusterFields, metricsDefaults, saveRejection } =
  await import("../app/admin/settings/use-cluster-settings.ts");
hooks.deregister();

test("A9 uses the schema defaults for cluster configuration and metric retention", () => {
  assert.deepEqual(clusterDefaults, {
    voter_target: 3, promotion_wait_s: 300, lease_ms: 4000, election_timeout_ms: 6000,
    drift_margin_ms: 500, underlay_mtu: 1500,
  });
  assert.deepEqual(metricsDefaults, { full_days: 7, hourly_days: 365 });
  assert.deepEqual(changesTo(clusterFields, clusterDefaults, {}).patch, {});
});

test("cluster patches allow only changed writable fields and use API units", () => {
  const { patch, errors } = changesTo(clusterFields, clusterDefaults, {
    voter_target: "3.0", promotion_wait_s: "5.5", lease_ms: "4.001", underlay_mtu: "9000",
    vip_address: "203.0.113.11", nephos_vip: null, etag: '"forged"',
  });
  assert.equal(errors.size, 0);
  assert.deepEqual(patch, { promotion_wait_s: 330, lease_ms: 4001, underlay_mtu: 9000 });
  assert.deepEqual(changesTo(clusterFields, clusterDefaults, {
    voter_target: "0", promotion_wait_s: "0", drift_margin_ms: "0.5001", underlay_mtu: "8000",
  }).errors.keys().toArray(), ["voter_target", "promotion_wait_s", "drift_margin_ms", "underlay_mtu"]);
});

test("a changed baseline preserves submitted changes while leaving refreshed fields out of the patch", () => {
  const edits = { full_days: "10" };
  const fields = Object.keys(metricsDefaults);
  assert.deepEqual(changesTo(fields, metricsDefaults, edits).patch, { full_days: 10 });
  assert.deepEqual(changesTo(fields, { full_days: 8, hourly_days: 400 }, edits).patch, { full_days: 10 });
  assert.deepEqual(changesTo(fields, { full_days: 10, hourly_days: 400 }, edits).patch, {});
});

test("422 projects exact pointers and 403 and 409 report why the save failed", () => {
  const error = new ApiError(422, "a9-test", [
    { field: "/metrics/full_days", message: "Choose another duration." },
    { field: "/placement/cpu_overcommit", message: "Review placement." },
  ]);
  const rejection = saveRejection(error, ["/metrics/full_days", "/metrics/hourly_days"]);
  assert.deepEqual(rejection.fields.get("/metrics/full_days"), ["Choose another duration."]);
  assert.deepEqual(rejection.messages, ["Review placement."]);
  assert.equal(rejection.requestId, "a9-test");
  assert.match(saveRejection(new ApiError(403), []).messages[0], /permission/);
  assert.match(saveRejection(new ApiError(409), []).messages[0], /conflicts/);
});
