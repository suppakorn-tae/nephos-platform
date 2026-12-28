// Checks the A2 view with synthetic snapshots and the self-only variant.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { ClusterMenu } = await import("../app/admin/cluster-menu.tsx");
const { ControlPlaneRecovery } = await import("../app/admin/settings/control-plane-recovery.tsx");
jsx.deregister();

const leader = { id: "node-a", name: "larch" };
const down = { id: "node-b", name: "beech" };
const standIn = { id: "node-c", name: "cedar" };
const status = {
  status: "degraded", quorum: "holds", voters_up: 2, voters: 2, nodes_up: 2, nodes: 3,
  leader, down: [{ node: down, since: "2026-12-19T08:22:00Z" }], stand_ins: [standIn], nephos_version: "2.4.7",
};

function render(inputs) {
  return renderToStaticMarkup(createElement(ClusterMenu, {
    status: { kind: "ready", value: status }, retryStatus() {}, retryOverview() {}, ...inputs,
  }));
}

test("the admin summary names reported members and alerts and derives usage in display units", () => {
  const markup = render({
    status: { kind: "ready", value: { ...status, leader: undefined, stand_ins: undefined } },
    overview: { kind: "ready", value: {
      status,
      capacity: { millivcpu_allocated: 6250, millivcpu_limit: 12000,
        ram_allocated_mib: 3072, ram_limit_mib: 8192, disk_promised_gib: 3840, disk_limit_gib: 5120,
        public_ips_used: 0, public_ips_total: 16 },
      pools: [
        { id: "p1", node: leader, name: "ssd", size_bytes: 800, used_bytes: 420 },
        { id: "p2", node: down, name: "hdd", size_bytes: 0, used_bytes: 0, usage: 0.85 },
      ],
      open_incidents: [
        { id: "i1", status: "acknowledged", policy: { name: "Disk pressure" }, message: "Replace failing disk" },
        { id: "i2", status: "resolved", message: "Old incident" },
      ],
    } },
  });

  assert.match(markup, /aria-expanded="false" aria-controls="([^"]+)" popoverTarget="\1"/);
  assert.match(markup, /popover="auto"/);
  for (const text of [
    "1 node down", "Degraded", "Holds", "2 of 2 voters up", "Stand-ins · cedar",
    "larch", "beech down", "Disk pressure · Replace failing disk", "6.25 of 12",
    "3 of 8 GiB", "3.75 of 5 TiB", "0 of 16", "52.5% used", "85% used",
  ]) assert.ok(markup.includes(text), text);
  assert.match(markup, /Nephos · 2.4.7/);
  assert.doesNotMatch(markup, /Admins see more on the Cluster pages\.|Old incident/);
  assert.equal((markup.match(/href="\/admin\/overview\/"/g) ?? []).length, 1);
});

test("missing measurements stay unavailable while zero remains a measurement", () => {
  const readOnly = { ...status, status: "read_only", quorum: "lost", leader: null, down: undefined };
  const markup = render({
    status: { kind: "ready", value: readOnly },
    overview: { kind: "ready", value: {
      status: readOnly, capacity: { millivcpu_allocated: 0, ram_limit_mib: 16384 },
      nodes: [{ ...down, health: "unreachable" }],
      pools: [{ id: "unknown", node: down, name: "Sparse", size_bytes: 0, used_bytes: 0 }],
    } },
  });
  assert.match(markup, /Cluster status, Read-only/);
  assert.match(markup, /Lost/);
  assert.match(markup, /No leader/);
  assert.match(markup, /beech down/);
  assert.match(markup, /<dt>vCPU allocated<\/dt><dd>0<\/dd>/);
  assert.match(markup, /<dt>RAM allocated<\/dt><dd>Limit 16 GiB<\/dd>/);
  assert.match(markup, /<dt>Open alerts<\/dt><dd><strong>Unavailable<\/strong>/);
  assert.doesNotMatch(markup, /0% used|NaN|Infinity/);
});

test("a self-only view exposes health, recovery and the return to projects", () => {
  const markup = render();
  assert.match(markup, /1 node down/);
  assert.match(markup, /href="\/projects\/"[^>]*>.*Back to projects/);
  assert.match(markup, /Nephos · 2.4.7/);
  assert.match(markup, /Admins see more on the Cluster pages\./);
  assert.match(markup, /Control plane recovery/);
  assert.doesNotMatch(markup, /href="\/admin\/|Quorum|beech|Capacity/);
  assert.match(render({ status: { kind: "ready", value: { ...status, nephos_version: undefined } } }), /Nephos · Unavailable/);
});

test("a status refusal hides the recovery entry and shows the request ID", () => {
  const markup = render({ status: { kind: "failed", status: 403, requestId: "recovery-denied-4" } });
  assert.match(markup, /Access to control plane recovery was refused\./);
  assert.match(markup, /<code>recovery-denied-4<\/code>/);
  assert.doesNotMatch(markup, /aria-haspopup="dialog"|Retry health/);
});

test("a degraded status without down-node observations keeps the health label", () => {
  const markup = render({ status: { kind: "ready", value: { ...status, down: undefined } } });
  assert.match(markup, /Cluster status, Degraded/);
  assert.doesNotMatch(markup, /node down/);
});

function renderRecovery(read) {
  return renderToStaticMarkup(createElement(ControlPlaneRecovery, {
    status: read, onClose() {}, onRetry() {},
  }));
}

test("T18 renders observed quorum, leader, voter counts and optional stand-ins", () => {
  const restored = renderRecovery({ kind: "ready", value: status });
  for (const label of ["Control plane recovery", "Cluster availability", "Restored", "larch", "2 of 2",
    "Stand-in", "cedar", "Next step", "Refresh resource state before repeating a write."]) {
    assert.ok(restored.includes(label), label);
  }
  assert.match(restored, /<dt>Quorum<\/dt><dd><strong>Restored<\/strong><\/dd>/);
  assert.match(restored, /<dt>Leader<\/dt><dd>larch<\/dd>/);
  assert.match(restored, /<dt>Voters reachable<\/dt><dd>2 of 2<\/dd>/);
  assert.match(restored, /<dt>Stand-in<\/dt><dd>cedar<\/dd>/);

  const multiple = renderRecovery({ kind: "ready", value: {
    ...status, stand_ins: [standIn, { id: "node-d", name: "alder" }],
  } });
  assert.match(multiple, /<dt>Stand-ins<\/dt><dd>cedar, alder<\/dd>/);

  const lost = renderRecovery({ kind: "ready", value: {
    ...status, quorum: "lost", leader: null, voters_up: 1, voters: 5, stand_ins: undefined,
  } });
  assert.match(lost, /<dt>Quorum<\/dt><dd><strong>Lost<\/strong><\/dd>/);
  assert.match(lost, /No leader/);
  assert.match(lost, /1 of 5/);
  assert.match(lost, /The control plane is read-only\. Running Orbs stay up\. Wait for quorum to return before making risky changes\./);
  assert.doesNotMatch(lost, /Stand-in|cedar|larch|Restored|before the election/);
});

test("T18 exposes loading and read failures with a retry action", () => {
  assert.match(renderRecovery({ kind: "loading" }), /Checking cluster status/);
  const failed = renderRecovery({ kind: "failed", status: 503, requestId: "recovery-42" });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Cluster status is unavailable/);
  assert.match(failed, /<code>recovery-42<\/code>/);
  assert.match(failed, /Retry/);
  assert.doesNotMatch(failed, /Voters reachable/);
});
