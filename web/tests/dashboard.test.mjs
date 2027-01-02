// Exercises the G17 dashboard rendering with typed fixtures and inert callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  // The shell reuses ProjectScope, which reads Next router state; the markup test stubs it.
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/project/overview/\"; }\nexport function useRouter() { return { push() {} }; }\n", shortCircuit: true };
    }
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { DashboardView } = await import("../app/project/overview/dashboard-view.tsx");
const { ToastProvider } = await import("../components/feedback/toast.tsx");
jsx.deregister();

const PROJECT = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const hoursAgo = hours => new Date(Date.now() - hours * 3600_000).toISOString();
// Anchor to yesterday's local midnight. It is always >= 24h in the past (now is at
// least today 00:00) and always falls on yesterday's calendar day, so agoLabel()
// renders "yesterday" at any wall-clock time. hoursAgo(26) used to cross into the
// day before yesterday while the clock was in 00:00-02:00, failing the /yesterday/
// assertion (see issue #1706).
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

function activity() {
  return [
    { id: 4, at: hoursAgo(8), actor: { name: "Tae", kind: "account" }, action: "update",
      resource_type: "orb", resource_id: "orb-3", summary: "resized train-3 to n1.large" },
    { id: 3, at: hoursAgo(10), actor: { name: "Tae", kind: "account" }, action: "update",
      resource_type: "volume", resource_id: "vol-1", summary: "took snapshots of dev-1's disks" },
    { id: 2, at: yesterday(), actor: { name: "Tae", kind: "account" }, action: "create",
      resource_type: "dns_record", resource_id: "dns-1", summary: "added DNS record api.train-net" },
    { id: 1, at: yesterday(), actor: { name: "Mai", kind: "account" }, action: "create",
      resource_type: "backup", resource_id: "bak-1", summary: "took snapshot nightly-1217 of db-1-data" },
  ];
}

function summary(overrides = {}) {
  return {
    project: { id: PROJECT, name: "ml", description: "Model training",
      created_at: "2026-10-02T09:00:00Z", my_role: "owner", ...(overrides.project ?? {}) },
    counts: {
      orbs: { total: 6, by_state: { running: 3, unknown: 1, stopped: 1, failed: 1 } },
      volumes: { total: 5 },
      backups: { total: 2, by_state: { failed: 1 } },
      alerts: { total: 2 },
      ...(overrides.counts ?? {}),
    },
    quotas: {
      project_id: PROJECT,
      lines: [
        { resource: "millivcpu", used: 12_000, cap: 32_000, source: "project" },
        { resource: "ram_mib", used: 22 * 1024, cap: 64 * 1024, source: "project" },
        { resource: "disk_gib", used: 870, cap: null, source: "project" },
        { resource: "public_ip", used: 3, cap: 5, source: "project" },
      ],
      ...(overrides.quotas ?? {}),
    },
    recent_activity: overrides.recent_activity ?? activity(),
    ...(overrides.cluster === undefined ? {} : { cluster: overrides.cluster }),
  };
}

function cluster(overrides = {}) {
  return {
    quorum: "lost", voters_up: 1, voters: 2,
    leader: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", name: "forge-1" },
    nodes_up: 1, nodes: 2, status: "read_only", nephos_version: "Nephos 1.0.0",
    ...overrides,
  };
}

const ready = value => ({ kind: "ready", value });
const failed = { kind: "failed", failure: {
  title: "The cluster status is unavailable.", instruction: "Retry shortly.", requestId: "req-9",
} };

function render(props = {}) {
  const calls = [];
  const inert = name => () => calls.push(name);
  // ProjectScope clears toasts on scope change, so the shell needs its provider.
  const markup = renderToStaticMarkup(createElement(ToastProvider, null, createElement(DashboardView, {
    selection: { kind: "selected", projectId: PROJECT },
    projectName: "ml", projectDescription: "Model training", role: "owner", readOnly: true,
    summary: ready(summary()),
    cluster: ready(cluster()),
    activity: ready(activity()),
    stream: { kind: "live" },
    onRetrySummary: inert("summary"), onRetryCluster: inert("cluster"),
    onRetryActivity: inert("activity"), onRetryStream: inert("stream"),
    onCreateOrb: inert("create"),
    ...props,
  })));
  return { markup, calls };
}

test("the read-only dashboard shows banner, cards, quotas, activity and cluster from its inputs", () => {
  const { markup, calls } = render();
  assert.match(markup, /The cluster is read-only\./);
  assert.match(markup, /Only 1 of 2 control nodes is up/);
  assert.match(markup, /your Orbs keep running\./i);
  assert.match(markup, /3 running, 1 unknown, 1 stopped, 1 failed/);
  assert.match(markup, /870 GiB/);
  assert.match(markup, /2 Orbs/);
  assert.match(markup, /2 open/);
  assert.match(markup, /12 of 32/);
  assert.match(markup, /22 of 64 GiB/);
  assert.match(markup, /870 GiB · no cap/);
  assert.match(markup, /3 of 5/);
  assert.match(markup, /<strong>Tae<\/strong> resized train-3 to n1\.large/);
  assert.match(markup, /8 h ago/);
  assert.match(markup, /yesterday/);
  assert.match(markup, /Read-only/);
  assert.match(markup, /Lost · 1 of 2 up/);
  assert.match(markup, /forge-1/);
  assert.match(markup, /1 of 2 up/);
  assert.match(markup, /Nephos 1\.0\.0/);
  assert.match(markup, /you(?:&#x27;|')re an owner/);
  // Rendering the screen never performs an action.
  assert.deepEqual(calls, []);
});

test("the viewer role and a writable cluster change the affordances", () => {
  const writable = render({
    role: "viewer", readOnly: false,
    cluster: ready(cluster({ status: "healthy", quorum: "holds", voters_up: 3, voters: 3, nodes_up: 4, nodes: 4 })),
  });
  assert.match(writable.markup, /you(?:&#x27;|')re a viewer/);
  assert.doesNotMatch(writable.markup, /The cluster is read-only\./);
  // The viewer keeps every reading but cannot start a create: the affordance stays visible
  // and disabled with its reason, as the read-only contract requires.
  assert.match(writable.markup, /aria-disabled="true"/);
  assert.match(writable.markup, /Your role is viewer; only members and owners create Orbs\./);
  assert.match(writable.markup, /Healthy/);
});

test("a healthy cluster for the owner leaves Create Orb enabled and hides the banner", () => {
  const { markup } = render({
    readOnly: false,
    cluster: ready(cluster({ status: "healthy", quorum: "holds" })),
  });
  assert.doesNotMatch(markup, /The cluster is read-only\./);
  assert.doesNotMatch(markup, /aria-disabled="true"/);
});

test("each panel fails, goes stale or loads on its own and offers retry", () => {
  const mixed = render({
    cluster: failed,
    activity: { kind: "stale", value: activity(), notice: "A change arrived while this page was open." },
  });
  assert.match(mixed.markup, /The cluster status is unavailable\./);
  assert.match(mixed.markup, /req-9/);
  assert.match(mixed.markup, /A change arrived while this page was open\./);
  // The summary keeps rendering while the cluster panel fails alone.
  assert.match(mixed.markup, /3 running, 1 unknown, 1 stopped, 1 failed/);
  assert.match(mixed.markup, /resized train-3 to n1\.large/);

  const loading = render({
    summary: { kind: "loading" }, cluster: { kind: "loading" }, activity: { kind: "loading" },
  });
  assert.match(loading.markup, /Loading the project summary/);
  assert.match(loading.markup, /Loading the cluster status/);
  assert.match(loading.markup, /Loading recent activity/);
});

test("a different dataset changes every card, quota and cluster reading", () => {
  const { markup } = render({
    summary: ready(summary({
      project: { name: "web", description: "Sites and APIs", my_role: "member" },
      counts: { orbs: { total: 2, by_state: { running: 2 } }, volumes: { total: 1 },
        backups: { total: 0 }, alerts: { total: 0 } },
      quotas: { project_id: PROJECT, lines: [
        { resource: "millivcpu", used: 1_000, cap: 8_000, source: "cluster_default" },
        { resource: "ram_mib", used: 2048, cap: null, source: "none" },
      ] },
      recent_activity: [],
    })),
    activity: ready([]),
    cluster: ready(cluster({ status: "degraded", quorum: "holds", voters_up: 2, voters: 3,
      nodes_up: 3, nodes: 4, leader: null, nephos_version: "Nephos 1.1.0" })),
    role: "member", readOnly: false,
  });
  assert.match(markup, /you(?:&#x27;|')re a member/);
  assert.match(markup, /2 running/);
  assert.match(markup, /0 open/);
  assert.match(markup, /1 of 8/);
  assert.match(markup, /2 GiB · no cap/);
  assert.match(markup, /Degraded/);
  assert.match(markup, /Holds/);
  assert.match(markup, /3 of 4 up/);
  assert.match(markup, /Nephos 1\.1\.0/);
  assert.match(markup, /No recent activity for this project yet\./);
});

test("a missing project selection asks for one instead of rendering panels", () => {
  const { markup } = render({ selection: { kind: "missing" } });
  assert.match(markup, /Select a project to open its dashboard\./);
  assert.doesNotMatch(markup, /3 running, 1 unknown, 1 stopped, 1 failed/);
  assert.doesNotMatch(markup, /Recent activity/);
});

test("the yesterday fixture renders yesterday at every local midnight boundary", () => {
  // The fixture anchors to yesterday's local midnight so agoLabel() renders
  // "yesterday" at any wall-clock time. hoursAgo(26) used to cross into the day
  // before yesterday while the clock was in 00:00-02:00, failing the /yesterday/
  // assertion (issue #1706). Pin the clock across and around that window — so the
  // result never depends on when the suite happens to run — and confirm the label.
  const RealDate = globalThis.Date;
  try {
    for (const time of ["T00:00:00.000", "T00:30:00.000", "T01:00:00.000",
      "T01:59:59.999", "T02:00:00.000", "T23:59:59.999"]) {
      const fixed = new RealDate("2027-06-15" + time).getTime();
      globalThis.Date = class extends RealDate {
        constructor(...args) { super(...(args.length === 0 ? [fixed] : args)); }
        static now() { return fixed; }
      };
      assert.match(render().markup, /yesterday/);
    }
  } finally {
    globalThis.Date = RealDate;
  }
});
