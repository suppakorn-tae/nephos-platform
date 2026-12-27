// Verifies cluster settings conversions, error projection and A48 timing boundaries.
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
const { changesTo, clusterDefaults, clusterFields, leaseTiming, metricsDefaults, saveRejection } =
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

for (const [name, lease, drift, timeout, safe, sum, delta, maxLease, minTimeout] of [
  ["default headroom", 4000, 500, 6000, true, 4500n, -1500n, 5499n, 4501n],
  ["A48 overflow", 5600, 500, 6000, false, 6100n, 100n, 5499n, 6101n],
  ["equality", 5500, 500, 6000, false, 6000n, 0n, 5499n, 6001n],
  ["largest safe lease", 5499, 500, 6000, true, 5999n, -1n, 5499n, 6000n],
  ["smallest safe timeout", 5600, 500, 6101, true, 6100n, -1n, 5600n, 6101n],
  ["one millisecond over", 5501, 500, 6000, false, 6001n, 1n, 5499n, 6002n],
  ["zero drift", 5999, 0, 6000, true, 5999n, -1n, 5999n, 6000n],
  ["all zero", 0, 0, 0, false, 0n, 0n, -1n, 1n],
  ["drift alone exceeds timeout", 0, 6010, 6000, false, 6010n, 10n, -11n, 6011n],
  ["signed inputs", -2, -3, -4, true, -5n, -1n, -2n, -4n],
  ["sum exceeds safe integer range", Number.MAX_SAFE_INTEGER, 2, Number.MAX_SAFE_INTEGER, false,
    9007199254740993n, 2n, 9007199254740988n, 9007199254740994n],
]) {
  test(`lease timing gives exact millisecond verdict and bounds for ${name}`, () => {
    const values = { lease_ms: lease, drift_margin_ms: drift, election_timeout_ms: timeout };
    assert.deepEqual(leaseTiming(values), {
      ...values, safe, sumMs: sum, timeoutMs: BigInt(timeout), deltaMs: delta,
      leaseLimitMs: maxLease + 1n, maxSafeLeaseMs: maxLease, minSafeTimeoutMs: minTimeout,
    });
  });
}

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
