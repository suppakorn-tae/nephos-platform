// Verifies the exported A1 route, including its admin entry, data refresh and responsive layout.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const overviewPath = "/admin/overview/";
const account = { id: "00000000-0000-4000-8000-000000000001", kind: "local", username: "admin", display_name: "Admin" };
const downSince = "2026-12-19T14:08:00Z";
const gibInBytes = 1024 ** 3;

function node(number, name, millivcpu, millivcpu_limit, ramGiB, ramLimitGiB) {
  return {
    id: "00000000-0000-4000-8000-" + String(number).padStart(12, "0"), name,
    role: "voter", is_leader: false, health: "ready", joined_at: "2026-12-15T08:00:00Z",
    cpu_threads: 32, ram_mib: ramLimitGiB * 1024,
    allocated: { millivcpu, millivcpu_limit, ram_mib: ramGiB * 1024, ram_limit_mib: ramLimitGiB * 1024 },
  };
}

const leader = { ...node(11, "forge-1", 15000, 35250, 25, 64), is_leader: true };
const down = { ...node(12, "forge-2", 12000, 23250, 18, 48), health: "unreachable",
  down_since: downSince, stand_in_at: "2026-12-19T14:13:00Z" };
const hestia = node(13, "hestia", 7000, 11250, 12, 32);
const atlas = node(14, "atlas", 3000, 23250, 6, 64);
const ref = ({ id, name }) => ({ id, name });

function pool(number, name, host, usedPercent, state = "healthy") {
  return {
    id: "00000000-0000-4000-8000-" + String(number).padStart(12, "0"),
    name, node: ref(host), used_bytes: usedPercent * gibInBytes, size_bytes: 100 * gibInBytes, state,
  };
}

const degraded = {
  status: {
    quorum: "holds", voters_up: 3, voters: 3, leader: ref(leader), stand_ins: [ref(atlas)],
    nodes_up: 3, nodes: 4, down: [{ node: ref(down), since: downSince }], status: "degraded",
  },
  capacity: {
    millivcpu_allocated: 37000, millivcpu_limit: 93000, ram_allocated_mib: 62464, ram_limit_mib: 212992,
    disk_promised_gib: 7987, disk_limit_gib: 20480, public_ips_used: 14, public_ips_total: 150,
  },
  pools: [
    pool(21, "ssd-thin", down, 84, "warning"), pool(22, "nvme-thin", leader, 62),
    pool(23, "hdd-thin", hestia, 41), pool(24, "nvme-thin", atlas, 10),
  ],
  nodes: [leader, down, hestia, atlas],
  open_incidents: [
    { id: "00000000-0000-4000-8000-000000000031", kind: "node_down", severity: "critical", message: "forge-2 down", status: "open", raised_at: downSince },
    { id: "00000000-0000-4000-8000-000000000032", kind: "pool_warning", severity: "warning", message: "ssd-thin at 84%", status: "open", raised_at: downSince },
  ],
};

async function stubOverview(page) {
  const control = { status: 200, snapshot: degraded, overviewReads: 0, methods: [] };
  await page.route("**/api/v1/**", route => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    control.methods.push(method);
    if (method !== "GET") return route.fulfill({ status: 405 });
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: {
      account, is_admin: true, auth: "session", expires_at: "2027-01-01T00:00:00Z",
    } });
    if (pathname === "/api/v1/me") return route.fulfill({ json: {
      account: { ...account, is_admin: true, created_at: "2026-10-01T00:00:00Z" },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: true,
    } });
    if (pathname === "/api/v1/projects") return route.fulfill({ json: { items: [], total_size: 0 } });
    if (pathname === "/api/v1/admin/cluster") {
      control.overviewReads++;
      if (control.status === 200) return route.fulfill({ json: control.snapshot });
      return route.fulfill({
        status: control.status, headers: { "X-Request-ID": "overview-test" },
        json: { status: control.status, title: "Overview unavailable" },
      });
    }
    return route.fulfill({ status: 404 });
  });
  return control;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-19T15:00:00Z"));
});

const poolTable = page => page.getByRole("table", { name: "Storage pools" });
const nodeTable = page => page.getByRole("table", { name: "Nodes" });
const refresh = page => page.getByRole("button", { name: "Refresh" });

test("Administration opens degraded health on desktop with keyboard controls and both themes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await stubOverview(page);
  await page.goto("/projects/");
  const entry = page.getByRole("link", { name: "Administration" });
  await expect(entry).toBeVisible();
  await entry.focus();
  await entry.press("Enter");
  await expect(page).toHaveURL(/\/admin\/overview\/$/);

  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(page.getByText("3 of 4 up")).toBeVisible();
  await expect(page.getByText("Degraded", { exact: true })).toBeVisible();
  await expect(page.locator("time")).toHaveAttribute("datetime", downSince);
  await expect(page.getByText("ssd-thin at 84%")).toBeVisible();
  await expect(page.getByText("37 of 93 · sum of node limits")).toBeVisible();
  await expect(poolTable(page).getByRole("row", { name: /ssd-thin/ })).toContainText("84%Warning");
  const downRow = nodeTable(page).getByRole("row", { name: /forge-2/ });
  await expect(downRow.getByText("Down", { exact: true })).toBeVisible();
  await expect(downRow).not.toContainText("stand-in voter");
  await expect(nodeTable(page).getByRole("row", { name: /atlas/ })).toContainText("stand-in voter");
  await expect(downRow.getByText("No data", { exact: true })).toHaveCount(2);
  await expect(nodeTable(page).getByText("No data", { exact: true })).toHaveCount(8);

  const allPools = page.getByRole("link", { name: "All pools" });
  const manageNodes = page.getByRole("link", { name: "Manage nodes" });
  await expect(allPools).toHaveAttribute("href", "/admin/pools/");
  await expect(manageNodes).toHaveAttribute("href", "/admin/nodes/");
  await page.keyboard.press("Tab");
  await expect(refresh(page)).toBeFocused();
  await expect(refresh(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(allPools).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(manageNodes).toBeFocused();

  const capacity = page.getByRole("region", { name: "Capacity" });
  await expect(capacity).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(capacity).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await expect(manageNodes).toBeFocused();
  await expect(poolTable(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(1440);
  const { violations } = await new AxeBuilder({ page }).include("main").analyze();
  expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
});

test("reload and keyboard refresh only read and render new capacity, pools and node inputs", async ({ page }) => {
  const control = await stubOverview(page);
  await page.goto(overviewPath);
  await expect(nodeTable(page).getByRole("row", { name: /forge-2/ })).toContainText("Down");

  const recovered = { ...down, health: "ready", down_since: null, stand_in_at: null,
    allocated: { millivcpu: 8500, millivcpu_limit: 24000, ram_mib: 10240, ram_limit_mib: 49152 } };
  control.snapshot = {
    ...degraded,
    status: { ...degraded.status, nodes_up: 4, down: [], status: "healthy" },
    capacity: { ...degraded.capacity, millivcpu_allocated: 33500, millivcpu_limit: 93750, public_ips_used: 9 },
    pools: [{ ...pool(25, "archive-thin", recovered, 20), usage: 0.27 }],
    nodes: [leader, recovered, hestia, atlas],
    open_incidents: [],
  };
  await page.reload();
  await expect(page.getByText("Healthy", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("4 of 4 up")).toBeVisible();
  await expect(page.getByText("33.5 of 93.75 · sum of node limits")).toBeVisible();
  await expect(page.getByText("9 of 150")).toBeVisible();
  await expect(poolTable(page).getByRole("row", { name: /archive-thin/ })).toContainText("27%");
  const recoveredRow = nodeTable(page).getByRole("row", { name: /forge-2/ });
  await expect(recoveredRow.getByText("Up", { exact: true })).toBeVisible();
  await expect(recoveredRow).toContainText("8.5 / 24");
  await expect(recoveredRow).toContainText("10 / 48 GiB");

  control.snapshot = { ...control.snapshot, pools: [] };
  await refresh(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("No storage pools.")).toBeVisible();
  await expect(refresh(page)).toBeFocused();
  expect(control.overviewReads).toBeGreaterThanOrEqual(3);
  expect([...new Set(control.methods)]).toEqual(["GET"]);
});

test("320px keeps the page within the viewport and the nodes region keyboard-scrollable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await stubOverview(page);
  await page.goto(overviewPath);
  await expect(page.getByRole("region", { name: "Health" })).toBeVisible();
  await expect(page.getByRole("link", { name: "All pools" })).toBeVisible();
  await expect(poolTable(page).getByText("Warning")).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage nodes" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);

  const scroll = page.getByRole("region", { name: "Node allocations and usage" });
  await page.getByRole("link", { name: "Manage nodes" }).focus();
  await page.keyboard.press("Tab");
  await expect(scroll).toBeFocused();
  await expect(scroll).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scroll.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await expect(nodeTable(page).getByRole("columnheader", { name: "RAM usage" })).toBeVisible();
});

test("failed and denied reads clear panels and retry can recover into read-only health", async ({ page }) => {
  const control = await stubOverview(page);
  control.status = 503;
  await page.goto(overviewPath);
  const error = page.getByRole("main").getByRole("alert");
  await expect(error).toContainText("Couldn’t load the cluster overview.");
  await expect(error).toContainText("Request ID overview-test");
  await expect(nodeTable(page)).toHaveCount(0);

  control.status = 200;
  control.snapshot = {
    ...degraded,
    status: { ...degraded.status, status: "read_only", quorum: "lost", voters_up: 1, leader: null },
  };
  const retry = page.getByRole("button", { name: "Retry" });
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Cluster is read-only.")).toBeVisible();
  await expect(page.getByText("Lost", { exact: true })).toBeVisible();
  await expect(page.getByText("No leader", { exact: true })).toBeVisible();
  await expect(refresh(page)).toBeFocused();

  control.status = 403;
  await page.keyboard.press("Enter");
  await expect(error).toContainText("Only administrators can view the cluster overview.");
  await expect(nodeTable(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "All pools" })).toHaveCount(0);
  expect([...new Set(control.methods)]).toEqual(["GET"]);
});

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const alternate = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const createdAt = "2026-12-26T04:00:00Z";
const scope = id => "?project=" + id;
const projectOverview = id => "/project/overview/" + scope(id);

function job(number, kind, type, name, state, progress, steps, extras = {}) {
  return {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b" + number,
    project_id: project, kind, state, target: { type, id: alternate, name },
    progress_pct: progress, steps,
    created_at: createdAt, created_by: { name: "Tae", kind: "account" }, ...extras,
  };
}

const jobs = [
  job("11", "orb.move", "orb", "dev-1", "running", 62, [
    { seq: 2, name: "Copy root disk", state: "running" },
    { seq: 1, name: "Check destination", state: "done" },
  ]),
  job("12", "volume.snapshot", "volume", "train-data", "queued", null, [
    { seq: 1, name: "Reserve snapshot space", state: "pending" },
  ]),
  job("13", "backup.create", "orb", "web-1", "failed", 33, [
    { seq: 1, name: "Write backup", state: "failed", error: "Folder full" },
  ], { error: { type: "about:blank", title: "Backup failed", detail: "Folder full",
    code: "POOL_FULL", status: 409, request_id: "req-backup-full" } }),
  job("14", "orb.create", "orb", "dev-2", "succeeded", 100, [
    { seq: 1, name: "Check project quota", state: "done" },
    { seq: 4, name: "Start the Orb", state: "done" },
    { seq: 2, name: "Reserve space on forge-1", state: "done" },
    { seq: 3, name: "Clone Ubuntu 24.04", state: "done" },
  ]),
];

const cluster = {
  quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4,
  status: "degraded", nephos_version: "1.0.0",
  leader: { id: alternate, name: "forge-1" },
  down: [{ node: { id: project, name: "forge-2" } }],
};

function summary(id, name, role) {
  return {
    project: { id, name, description: "Model training", created_at: createdAt, my_role: role },
    counts: {
      orbs: { total: 6, by_state: { running: 3, unknown: 1, stopped: 1, failed: 1 } },
      volumes: { total: 5 }, backups: { total: 2, by_state: { failed: 1 } }, alerts: { total: 2 },
    },
    quotas: { project_id: id, lines: [
      { resource: "millivcpu", used: 12_000, cap: 32_000, source: "project" },
      { resource: "ram_mib", used: 22 * 1024, cap: 64 * 1024, source: "project" },
      { resource: "disk_gib", used: 870, cap: null, source: "none" },
      { resource: "public_ip", used: 3, cap: 5, source: "project" },
    ] },
    recent_activity: [{ id: 1, at: createdAt, actor: { name: "Tae", kind: "account" },
      action: "update", resource_type: "orb", resource_id: alternate, summary: "resized train-3 to n1.large" }],
  };
}

async function stubApi(page, options = {}) {
  const id = options.id ?? project;
  const name = options.name ?? "ml";
  const control = { listStatus: 200, role: options.role ?? "owner", items: options.items ?? jobs,
    more: options.more, rejectCancel: false, cancelNetworkFailure: false, cancelStatus: 0, rejectedState: "running", idleStream: options.idleStream ?? false };
  const writes = [];
  const lists = [];
  const reads = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const problem = (status, requestId) => route.fulfill({ status, headers: { "X-Request-Id": requestId },
      json: { type: "about:blank", title: "Request failed", status } });

    if (request.method() === "POST") {
      writes.push({ path: pathname, csrf: request.headers()["x-csrf-token"] });
      const row = control.items.find(item => pathname === "/api/v1/operations/" + item.id + "/cancel");
      if (!row || control.role !== "owner" || request.headers()["x-csrf-token"] !== "fixture-csrf")
        return problem(403, "req-denied");
      if (control.cancelNetworkFailure) return route.abort("failed");
      if (control.cancelStatus) return problem(control.cancelStatus, "req-cancel-failed");
      if (control.rejectCancel) {
        control.items = control.items.map(item => item.id === row.id ? { ...item, state: control.rejectedState } : item);
        return problem(409, "req-claimed");
      }
      const cancelled = { ...row, state: "cancelled" };
      control.items = control.items.map(item => item.id === row.id ? cancelled : item);
      return route.fulfill({ json: cancelled });
    }
    if (pathname === "/api/v1/projects/" + id + "/summary")
      return route.fulfill({ json: summary(id, name, control.role) });
    if (pathname === "/api/v1/projects/" + id + "/operations") {
      const token = searchParams.get("page_token");
      lists.push(token);
      if (control.listStatus !== 200) return problem(control.listStatus, "req-list-g23");
      const filtered = searchParams.get("state") ? control.items.filter(item => item.state === searchParams.get("state")) : control.items;
      const items = token === "more-jobs" ? control.more : filtered;
      return route.fulfill({ json: { items, total_size: filtered.length + (control.more?.length ?? 0),
        next_page_token: control.more && !token ? "more-jobs" : null } });
    }
    if (pathname.startsWith("/api/v1/operations/")) {
      const selected = pathname.split("/").at(-1);
      reads.push(selected);
      const row = [...control.items, ...(control.more ?? [])].find(item => item.id === selected);
      return row ? route.fulfill({ json: row }) : problem(404, "req-detail-g23");
    }
    if (pathname === "/api/v1/cluster/status") return route.fulfill({ json: cluster });
    if (pathname === "/api/v1/events") {
      // Keep the stream open during visual capture so the background stays in its normal state.
      if (control.idleStream) return;
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: {
      is_admin: false, auth: "session", expires_at: "2026-12-27T00:00:00Z", csrf_token: "fixture-csrf",
      account: { id: alternate, kind: "local", username: "tae", display_name: "Tae" },
    } });
    return problem(404, "req-unexpected");
  });
  return { control, lists, reads, writes };
}


test("G28 clears the scoped filter and opens an existing operation record", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const { control, reads } = await stubApi(page, { items: jobs.filter(job => job.state !== "running"), idleStream: true });
  const queries = [];
  page.on("request", request => { if (request.url().includes("/operations") && request.method() === "GET") queries.push(request.url()); });
  await page.goto(projectOverview(project));
  const entry = page.getByRole("link", { name: "Project operations" });
  await entry.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "No active operations" })).toBeVisible();
  await expect(panel.getByText("Clear the state filter to review completed and failed operations.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Close project operations" })).toBeFocused();
  expect(queries.some(url => new URL(url).searchParams.get("state") === "running")).toBeTruthy();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/dark-1440.png" });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/narrow-320.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await panel.getByRole("button", { name: "Clear filter" }).click();
  await expect(panel.getByRole("button", { name: "Close project operations" })).toBeFocused();
  await expect(panel.getByText("All states")).toBeVisible();
  await expect(panel.getByText("train-data")).toBeVisible();
  expect(queries.some(url => new URL(url).pathname.endsWith("/operations") && !new URL(url).searchParams.has("state"))).toBeTruthy();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/cleared-filter-list.png" });
  await panel.getByRole("button", { name: /train-data/ }).click();
  await expect(page.getByText("Reserve snapshot space")).toBeVisible();
  expect(reads).toContain(control.items[0].id);
  await page.getByRole("button", { name: "Back to operations" }).click();
  await expect(page.getByRole("button", { name: /train-data/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
});

test("G28 denied read does not expose operations and retry recovers", async ({ page }) => {
  const { control } = await stubApi(page, { items: [] });
  control.listStatus = 403;
  await page.goto(projectOverview(project));
  await page.getByRole("link", { name: "Project operations" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("alert")).toContainText("access");
  await expect(panel.getByText("Clear the state filter to review completed and failed operations.")).toHaveCount(0);
  control.listStatus = 200;
  await panel.getByRole("button", { name: "Retry" }).click();
  await expect(panel.getByRole("heading", { name: "No active operations" })).toBeVisible();
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("link", { name: "Project operations" })).toBeFocused();
});
