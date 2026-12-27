// Covers A1 rendering with typed snapshots and unavailable readings.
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
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") return {
      format: "module", source: "export function useSearchParams() {}\nexport function usePathname() {}",
      shortCircuit: true,
    };
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { OverviewView } = await import("../app/admin/overview/overview-view.tsx");
const { DashboardOperationsView } = await import("../app/project/overview/dashboard-view.tsx");
jsx.deregister();

const leader = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "juniper" };
const status = { quorum: "holds", voters_up: 1, voters: 1, leader, nodes_up: 1, nodes: 1, status: "healthy" };
const node = {
  ...leader, role: "voter", is_leader: true, health: "ready",
  joined_at: "2026-12-15T06:20:00Z", cpu_threads: 20, ram_mib: 32768,
  allocated: { millivcpu: 7250, millivcpu_limit: 16000, ram_mib: 8192, ram_limit_mib: 30720 },
};
const pool = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", node: leader, name: "local-thin",
  used_bytes: 64, size_bytes: 100, state: "healthy",
};
const capacity = {
  millivcpu_allocated: 7250, millivcpu_limit: 16000, ram_allocated_mib: 8192, ram_limit_mib: 30720,
  disk_promised_gib: 512, disk_limit_gib: 4096, public_ips_used: 0, public_ips_total: 0,
};

function render(state) {
  return renderToStaticMarkup(createElement(OverviewView, {
    state, onRefresh: () => assert.fail("Rendering the overview must not refresh it"),
  }));
}

test("healthy overview uses returned usage, limits and allocation instead of hardware size", () => {
  const markup = render({ kind: "ready", value: { status, capacity, nodes: [node], pools: [pool], open_incidents: [] } });
  assert.match(markup, /<h1>Overview<\/h1>/);
  assert.match(markup, /1 of 1 up/);
  assert.match(markup, /<div>Healthy<\/div>/);
  assert.match(markup, /7\.25 of 16/);
  assert.match(markup, /8 of 30 GiB/);
  assert.match(markup, /0\.5 of 4 TiB/);
  assert.match(markup, /0 of 0/);
  assert.match(markup, /7\.25 \/ 16/);
  assert.match(markup, /8 \/ 30 GiB/);
  assert.match(markup, /local-thin/);
  assert.match(markup, /64%/);
  assert.match(markup, /No data<\/td><td[^>]*>No data/);
});

test("cluster and row changes render independently from missing optional readings", () => {
  const readOnly = { ...status, quorum: "lost", status: "read_only", leader: null, voters_up: 0, nodes_up: 0 };
  const markup = render({ kind: "ready", value: {
    status: readOnly, capacity: { disk_promised_gib: 75, disk_limit_gib: 160 },
    nodes: [{ ...node, is_leader: false, health: "unreachable", stand_in_at: "2026-12-19T14:13:00Z",
      allocated: { millivcpu: 0 } }],
    pools: [],
  } });
  assert.match(markup, /Cluster is read-only/);
  assert.match(markup, />Lost</);
  assert.match(markup, /No leader/);
  assert.match(markup, /75 of 160 GiB/);
  assert.match(markup, /No storage pools\./);
  assert.match(markup, />Down</);
  assert.match(markup, /0 · limit unavailable/);
  assert.match(markup, /Open alerts<\/dt><dd[^>]*>No data/);
  assert.doesNotMatch(markup, /local-thin|7\.25|stand-in voter/);

  const partial = render({ kind: "ready", value: { status, capacity: {} } });
  assert.match(partial, /Storage pool data is unavailable/);
  assert.match(partial, /Node data is unavailable/);
});

test("loading and rejected reads present shared feedback and the retry control", () => {
  assert.match(render({ kind: "loading" }), /role="status">Loading cluster overview/);
  const markup = render({ kind: "failed", title: "Cluster read failed.", instruction: "Retry shortly.", requestId: "req-1" });
  assert.match(markup, /Cluster read failed/);
  assert.match(markup, /Request ID <code>req-1<\/code>/);
  assert.match(markup, />Retry<\/span>/);
  assert.doesNotMatch(markup, /<table/);
});


test("filtered operation history renders the count and recovery without fabricated rows", () => {
  const markup = renderToStaticMarkup(createElement(DashboardOperationsView, {
    projectName: "research", filter: "running", read: { kind: "ready", value: { items: [], total_size: 0 } },
    clearFilter() {}, retry() {}, more() {}, onOpen() {}, onClose() {},
  }));
  assert.match(markup, /No active operations/);
  assert.match(markup, /research/);
  assert.match(markup, /Matching jobs/);
  assert.match(markup, /Clear the state filter to review completed and failed operations/);
  assert.match(markup, /Clear filter/);
});
