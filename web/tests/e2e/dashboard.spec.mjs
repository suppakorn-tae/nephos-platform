// Exercises the G17 dashboard in a real browser: fixture permutations plus the routed
// screen against stubbed summary, cluster-status and SSE reads.
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const PROJECT = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const EVIDENCE = "/tmp/dex-forge/evidence/U05-G17";

// Freeze the browser clock so relative "8 h ago / yesterday" labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const hoursAgo = hours => new Date(Date.parse("2026-12-26T12:00:00Z") - hours * 3600_000).toISOString();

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
    recent_activity: [
      { id: 4, at: hoursAgo(8), actor: { name: "Tae", kind: "account" }, action: "update",
        resource_type: "orb", resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11",
        summary: "resized train-3 to n1.large" },
      { id: 3, at: hoursAgo(10), actor: { name: "Tae", kind: "account" }, action: "update",
        resource_type: "volume", resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12",
        summary: "took snapshots of dev-1's disks" },
      { id: 2, at: hoursAgo(30), actor: { name: "Tae", kind: "account" }, action: "create",
        resource_type: "dns_record", resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13",
        summary: "added DNS record api.train-net" },
      { id: 1, at: hoursAgo(31), actor: { name: "Mai", kind: "account" }, action: "create",
        resource_type: "backup", resource_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14",
        summary: "took snapshot nightly-1217 of db-1-data" },
    ],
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

// The shell reuses ProjectScope and the toast provider; the fixture stubs the router.
const stubNextNavigation = {
  name: "stub-next-navigation",
  setup(build) {
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      loader: "js",
      contents: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/project/overview/\"; }\nexport function useRouter() { return { push() {} }; }\n",
    }));
  },
};

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    // The overview page's head carries the shared chunk plus this route's compiled css.
    const html = await readFile(new URL("../../out/project/overview/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/dashboard.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-dashboard-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    return { styles: links.join(""), script };
  })();
  return assetsPromise;
}

async function openDashboard(page, fixture) {
  const { styles, script } = await assets();
  await page.addInitScript(data => { globalThis.dashboardFixture = data; }, fixture);
  await page.route("**/test-dashboard.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-dashboard/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>G17 dashboard fixture</title>" + styles +
      "</head><body><div id=\"fixture\"></div>\n" +
      "<script defer src=\"/test-dashboard.js\"></script></body></html>",
  }));
  await page.goto("/test-dashboard/");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
}

async function eventsOf(page) {
  return page.evaluate(() => globalThis.dashboardEvents);
}

// --- Fixture permutations: the view follows its typed inputs and emits callbacks. ---

test("the fixture shows read-only affordances and each retry emits its callback", async ({ page }) => {
  await openDashboard(page, {
    readOnly: true,
    summary: { kind: "stale", value: summary(), notice: "A change arrived while this page was open." },
    cluster: { kind: "ready", value: cluster() },
    activity: { kind: "ready", value: summary().recent_activity },
  });
  await expect(page.getByText("The cluster is read-only.")).toBeVisible();
  const create = page.getByRole("button", { name: /Create Orb/ });
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await expect(create).toHaveAttribute("title", /cluster is read-only/);
  // A disabled affordance must not emit the create callback even when pressed.
  await create.dispatchEvent("click");
  expect(await eventsOf(page)).toEqual([]);

  await page.getByRole("button", { name: "Retry" }).first().click();
  expect(await eventsOf(page)).toContainEqual({ event: "retry-summary" });
});

test("stale and failed panels each keep their own retry visible", async ({ page }) => {
  await openDashboard(page, {
    readOnly: true,
    summary: { kind: "stale", value: summary(), notice: "A change arrived while this page was open." },
    cluster: { kind: "failed", failure: {
      title: "The cluster status is unavailable.", instruction: "Retry shortly.", requestId: "req-9",
    } },
    activity: { kind: "ready", value: [] },
  });
  const alerts = page.getByRole("status");
  await expect(alerts.filter({ hasText: "A change arrived while this page was open." })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "The cluster status is unavailable." })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "req-9" })).toBeVisible();
  // The healthy summary keeps rendering beside the failed cluster panel.
  await expect(page.getByText("3 running, 1 unknown, 1 stopped, 1 failed")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).nth(1).click();
  expect(await eventsOf(page)).toContainEqual({ event: "retry-cluster" });
});

test("a viewer keeps every reading but loses the create affordance", async ({ page }) => {
  await openDashboard(page, {
    role: "viewer",
    readOnly: false,
    summary: { kind: "ready", value: summary({ project: { my_role: "viewer" } }) },
    cluster: { kind: "ready", value: cluster({ status: "healthy", quorum: "holds" }) },
    activity: { kind: "ready", value: [] },
  });
  await expect(page.getByText(/you're a viewer/)).toBeVisible();
  const create = page.getByRole("button", { name: /Create Orb/ });
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await expect(create).toHaveAttribute("title", /viewer/);
});

test("keyboard reaches the create control and the panel links", async ({ page }) => {
  await openDashboard(page, {
    summary: { kind: "ready", value: summary() },
    cluster: { kind: "ready", value: cluster({ status: "healthy", quorum: "holds" }) },
    activity: { kind: "ready", value: [] },
  });
  const create = page.getByRole("button", { name: /Create Orb/ });
  // Tab order reaches the create control after the breadcrumb link, with a visible ring.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(create).toBeFocused();
  await expect(create).toHaveCSS("outline-style", "solid");
  const status = page.getByRole("link", { name: "Status" });
  await status.focus();
  await expect(status).toBeFocused();
});

test("both themes and the 320px layout keep the panels readable", async ({ page }) => {
  mkdirSync(EVIDENCE, { recursive: true });
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await openDashboard(page, {
      readOnly: true,
      summary: { kind: "ready", value: summary() },
      cluster: { kind: "ready", value: cluster() },
      activity: { kind: "ready", value: summary().recent_activity },
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: EVIDENCE + "/G17-" + scheme + "-1440.png", fullPage: true });
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({ path: EVIDENCE + "/G17-" + scheme + "-320.png", fullPage: true });
  }
});

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

function sseBody(frames) {
  return frames.map(frame => ": ping\n\n" + "event: " + frame.type + "\ndata: " + JSON.stringify(frame) + "\n\n").join("");
}

async function openRoutedDashboard(page, {
  summaryBody = summary(), clusterBody = cluster(), frames = [],
} = {}) {
  // The control stays mutable so a test can heal a failed panel before its retry click.
  const control = { summaryStatus: 200, clusterStatus: 200 };
  const state = { reads: { summary: 0, cluster: 0, stream: 0 }, writes: [], control };
  await page.route("**/api/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      state.writes.push(request.method() + " " + pathname);
      return route.fulfill({ status: 405, contentType: "application/json", body: "{}" });
    }
    if (pathname === "/api/v1/projects/" + PROJECT + "/summary") {
      state.reads.summary++;
      if (control.summaryStatus !== 200) {
        return route.fulfill({ status: control.summaryStatus, contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", title: "Summary unavailable", status: control.summaryStatus }) });
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(summaryBody) });
    }
    if (pathname === "/api/v1/cluster/status") {
      state.reads.cluster++;
      if (control.clusterStatus !== 200) {
        return route.fulfill({ status: control.clusterStatus, contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", title: "Status unavailable", status: control.clusterStatus }) });
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(clusterBody) });
    }
    if (pathname === "/api/v1/events") {
      state.reads.stream++;
      return route.fulfill({
        contentType: "text/event-stream", body: sseBody([
          { type: "hello", at: hoursAgo(1), data: {} },
          ...frames,
        ]),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/project/overview/?project=" + PROJECT);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  return state;
}

test("the routed dashboard reads its three sources once and never mutates on reload", async ({ page }) => {
  const state = await openRoutedDashboard(page, {});
  await expect(page.getByText("3 running, 1 unknown, 1 stopped, 1 failed")).toBeVisible();
  await expect(page.getByText("12 of 32")).toBeVisible();
  await expect(page.getByText("The cluster is read-only.")).toBeVisible();
  await expect(page.getByText("8 h ago")).toBeVisible();
  // The page reads each source once; the shared bar's cluster pill reads the same status
  // once per mount, so the cluster count carries one extra read per load.
  expect(state.reads).toEqual({ summary: 1, cluster: 2, stream: 1 });
  expect(state.writes).toEqual([]);
  await page.reload();
  await expect(page.getByText("The cluster is read-only.")).toBeVisible();
  expect(state.reads).toEqual({ summary: 2, cluster: 4, stream: 2 });
  expect(state.writes).toEqual([]);
});

test("a failed cluster panel retries on its own while the summary keeps rendering", async ({ page }) => {
  const state = await openRoutedDashboard(page, {});
  state.control.clusterStatus = 503;
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: /unavailable/ })).toBeVisible();
  await expect(page.getByText("3 running, 1 unknown, 1 stopped, 1 failed")).toBeVisible();
  const clusterPanel = page.getByRole("region", { name: "Cluster" });
  state.control.clusterStatus = 200;
  const readsBefore = state.reads.cluster;
  await clusterPanel.getByRole("button", { name: "Retry" }).click();
  await expect.poll(() => state.reads.cluster).toBe(readsBefore + 1);
  await expect(page.getByText("Lost · 1 of 2 up")).toBeVisible();
  expect(state.writes).toEqual([]);
});

test("stream frames refresh the cluster panel and mark the summary stale independently", async ({ page }) => {
  const state = await openRoutedDashboard(page, {
    frames: [
      { type: "resource.changed", at: "2026-12-26T12:00:10Z", project_id: PROJECT,
        data: { resource_type: "orb", id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", change: "updated", state: "running" } },
      // The frame lands after the frozen mount clock so it outranks the initial read.
      { type: "cluster.status", at: "2026-12-26T12:00:30Z",
        data: cluster({ status: "degraded", quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4 }) },
    ],
  });
  // The streamed cluster.status frame wins over the initial read.
  await expect(page.getByText("Degraded")).toBeVisible();
  await expect(page.getByText("Holds")).toBeVisible();
  await expect(page.getByText("3 of 4 up")).toBeVisible();
  // Both reads the change frame touched carry the notice independently.
  const stale = page.getByRole("status").filter({ hasText: /change arrived while this page was open/ });
  await expect(stale).toHaveCount(2);
  await expect(stale.first()).toBeVisible();
  // The summary keeps its values and offers its own retry.
  await expect(page.getByText("3 running, 1 unknown, 1 stopped, 1 failed")).toBeVisible();
  const summaryStale = page.locator("section.dashboard-counts").getByRole("button", { name: "Retry" });
  await summaryStale.click();
  await expect.poll(() => state.reads.summary).toBe(2);
  expect(state.writes).toEqual([]);
});

test("a missing project selection asks for one instead of reading the summary", async ({ page }) => {
  const state = await openRoutedDashboard(page, {});
  expect(state.reads.summary).toBe(1);
  await page.goto("/project/overview/");
  await expect(page.getByText("Select a project to open its dashboard.")).toBeVisible();
  expect(state.reads.summary).toBe(1);
  expect(state.writes).toEqual([]);
});
