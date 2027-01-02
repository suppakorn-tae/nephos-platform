// Exercises the exported operations entry, scoped requests, permissions and drawer states.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const alternate = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const createdAt = "2026-12-26T04:00:00Z";
const scope = id => "?project=" + id;
const overview = id => "/project/overview/" + scope(id);
const operations = id => "/project/operations/" + scope(id);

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
      const items = token === "more-jobs" ? control.more : control.items;
      return route.fulfill({ json: { items, total_size: control.items.length + (control.more?.length ?? 0),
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

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00Z"));
});

function drawer(page) {
  return page.getByRole("dialog", { name: "Project operations" });
}

test("enters and exits with the keyboard, reads observed steps, and cancels only after review", async ({ page }) => {
  const { lists, reads, writes } = await stubApi(page);
  await page.goto(overview(project));
  const entry = page.getByRole("link", { name: "Project operations" });
  await entry.focus();
  await page.keyboard.press("Enter");
  const panel = drawer(page);
  const close = panel.getByRole("button", { name: "Close project operations" });
  await expect(close).toBeFocused();
  await expect(close).toHaveCSS("outline-style", "solid");
  await expect(panel.getByText("Project ml")).toBeVisible();
  await expect(panel.getByText("Open an operation to see each step.", { exact: false })).toBeVisible();
  for (const label of ["Running", "Queued", "Failed", "Succeeded", "62%", "Folder full", "Copy root disk"])
    await expect(panel.getByRole("list", { name: "Operations" }).getByText(label, { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);

  await page.keyboard.press("Tab");
  const running = panel.getByRole("button", { name: "Move orb · dev-1" });
  await expect(panel.getByRole("combobox", { name: "State filter" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(running).toBeFocused();
  await page.keyboard.press("Enter");
  const back = panel.getByRole("button", { name: "Back to operations" });
  await expect(back).toBeFocused();
  await expect(panel.getByRole("listitem").first()).toHaveText(/Check destination.*Done/);
  await expect(panel.getByRole("listitem").nth(1)).toHaveText(/Copy root disk.*Running/);
  await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await expect.poll(() => reads).toEqual([jobs[0].id]);
  await back.click();
  await expect(running).toBeFocused();

  await panel.getByRole("button", { name: "Create backup · web-1" }).click();
  await expect(panel.getByText("req-backup-full")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await back.click();

  await panel.getByRole("button", { name: "Snapshot volume · train-data" }).click();
  const cancel = panel.getByRole("button", { name: "Cancel", exact: true });
  await cancel.click();
  const keep = panel.getByRole("button", { name: "Keep operation" });
  await expect(keep).toBeFocused();
  await keep.press("Enter");
  await expect(cancel).toBeFocused();
  expect(writes).toEqual([]);
  await cancel.click();
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(back).toBeFocused();
  await expect.poll(() => writes).toEqual([{ path: "/api/v1/operations/" + jobs[1].id + "/cancel", csrf: "fixture-csrf" }]);
  await back.click();
  await expect(panel.getByRole("list", { name: "Operations" }).getByText("Cancelled", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(entry).toBeFocused();
  expect(lists).toEqual([null]);
});

test("direct load and reload are read-only, then Close returns to the project entry", async ({ page }) => {
  const initialItems = jobs.map(item => item.state === "queued" ? { ...item, state: "running" } : item);
  const { control, lists, writes } = await stubApi(page, { items: initialItems });
  await page.goto(operations(project));
  const panel = drawer(page);
  await expect(panel.getByRole("button", { name: "Snapshot volume · train-data" })).toBeVisible();
  expect(lists).toContain(null);
  const listsBeforeReload = lists.length;
  control.items = jobs;
  await page.reload();
  await expect(panel.getByRole("list", { name: "Operations" }).getByText("Queued", { exact: true })).toBeVisible();
  expect(lists.slice(listsBeforeReload)).toContain(null);
  expect(writes).toEqual([]);
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(overview(project).replace("?", "\\?") + "#project-operations$"));
  await expect(panel).toBeHidden();
  await expect(page.getByRole("link", { name: "Project operations" })).toBeFocused();
});

test("a different project and member role render alternate rows without an owner action", async ({ page }) => {
  const longName = "archival-volume-with-a-long-unbroken-target-name-for-narrow-layout";
  const queued = job("22", "volume.grow", "volume", longName, "queued", 0, [], { project_id: alternate });
  const completed = job("23", "orb.resize", "orb", "batch-2", "succeeded", 100, [
    { seq: 1, name: "Apply capacity", state: "done" },
  ], { project_id: alternate });
  const { writes, lists } = await stubApi(page, { id: alternate, name: "Build", role: "member",
    items: [queued], more: [completed] });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(operations(alternate));
  const panel = drawer(page);
  await expect(panel.getByText("Project Build")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Grow volume · " + longName })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Move orb · dev-1" })).toHaveCount(0);
  const light = await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  await expect(panel).toHaveCSS("width", "520px");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(panel).not.toHaveCSS("background-color", light);
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(panel).toHaveCSS("width", "320px");
  await expect.poll(() => panel.evaluate(el => el.querySelector(".operations-body").scrollWidth)).toBeLessThanOrEqual(320);
  await panel.getByRole("button", { name: "Load more" }).click();
  await expect(panel.getByRole("button", { name: "Resize orb · batch-2" })).toBeVisible();
  expect(lists).toEqual([null, "more-jobs"]);
  await panel.getByRole("button", { name: "Grow volume · " + longName }).click();
  await expect(panel.getByText("Queued", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  expect(writes).toEqual([]);
});

test("a failed list read can retry into the empty state", async ({ page }) => {
  const { control, writes } = await stubApi(page, { items: [] });
  control.listStatus = 503;
  await page.goto(operations(project));
  const panel = drawer(page);
  await expect(panel.getByRole("alert")).toContainText("Couldn’t load project operations.");
  await expect(panel.getByRole("alert")).toContainText("req-list-g23");
  control.listStatus = 200;
  await panel.getByRole("button", { name: "Retry" }).click();
  await expect(panel.getByRole("status")).toHaveText("No operations for this project.");
  expect(writes).toEqual([]);
});

test("a project role change blocks the write and a claimed job is reconciled by reading it", async ({ page }) => {
  const { control, writes, reads } = await stubApi(page);
  await page.goto(operations(project));
  const panel = drawer(page);
  const queued = panel.getByRole("button", { name: "Snapshot volume · train-data" });
  await queued.click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  control.role = "member";
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Couldn’t cancel the operation.");
  await expect(panel.getByRole("button", { name: /Cancel/ })).toHaveCount(0);
  expect(writes).toEqual([]);

  control.role = "owner";
  control.rejectCancel = true;
  await page.reload();
  await queued.click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  const refusal = page.getByRole("dialog", { name: "Cancellation refused" });
  await expect(refusal.getByRole("button", { name: "Close refusal" })).toBeFocused();
  await expect(refusal.getByText("Job already running")).toBeVisible();
  await expect(refusal.getByText("Running", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveAccessibleName("Project operations");
  await expect(panel.getByText("Running", { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(reads).toEqual([jobs[1].id, jobs[1].id, jobs[1].id]);
});


test("a failed cancellation stays retryable without a refusal", async ({ page }) => {
  const { control } = await stubApi(page);
  await page.goto(operations(project));
  const panel = drawer(page);
  await panel.getByRole("button", { name: "Snapshot volume · train-data" }).click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  control.cancelNetworkFailure = true;
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Couldn’t cancel the operation.");
  await expect(panel.getByText("Queued", { exact: true })).toBeVisible();
  await expect(panel.getByText("Cancellation refused")).toHaveCount(0);
  control.cancelNetworkFailure = false;
  control.cancelStatus = 503;
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("req-cancel-failed");
  await expect(panel.getByText("Cancellation refused")).toHaveCount(0);
  control.cancelStatus = 0;
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("G25 refusal returns focus to its originating row and captures evidence", async ({ page }) => {
  const { control } = await stubApi(page, { idleStream: true });
  control.rejectCancel = true;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(operations(project));
  const panel = page.locator(".operations-drawer");
  const row = panel.getByRole("button", { name: "Snapshot volume · train-data" });
  await row.click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel).toHaveAccessibleName("Cancellation refused");
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G25/light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G25/dark-1440.png" });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => panel.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G25/narrow-320.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await panel.getByRole("button", { name: "Back to operations" }).click();
  await expect(row).toBeFocused();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G25/list-after-return.png" });
});


test("terminal refusals show the refreshed state and Close keeps the detail", async ({ page }) => {
  const { control } = await stubApi(page);
  control.rejectCancel = true;
  control.rejectedState = "succeeded";
  await page.goto(operations(project));
  const panel = page.locator(".operations-drawer");
  await panel.getByRole("button", { name: "Snapshot volume · train-data" }).click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  await panel.getByRole("button", { name: "Cancel operation", exact: true }).click();
  await expect(panel).toHaveAccessibleName("Cancellation refused");
  await expect(panel.getByText("Succeeded", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toHaveAccessibleName("Project operations");
  await expect(panel.getByRole("button", { name: "Back to operations" })).toBeFocused();
  await expect(panel.getByText("Succeeded", { exact: true })).toBeVisible();
});

test("G26 renders observed completion, returns focus, and captures the adjacent failure", async ({ page }) => {
  const { lists, reads, writes } = await stubApi(page, { idleStream: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(overview(project));
  const entry = page.getByRole("link", { name: "Project operations" });
  await entry.click();
  const list = drawer(page);
  const row = list.getByRole("button", { name: "Create orb · dev-2" });
  await row.press("Enter");
  const completion = page.getByRole("dialog", { name: "Operation complete" });
  const close = completion.getByRole("button", { name: "Close", exact: true });
  const view = completion.getByRole("button", { name: "View operation" });
  await expect(view).toBeFocused();
  await expect(completion.getByText("Operation summary")).toBeVisible();
  await expect(completion.getByText("Create dev-2")).toBeVisible();
  await expect(completion.getByText("Succeeded", { exact: true })).toBeVisible();
  await expect(completion.getByText("4 of 4", { exact: true })).toBeVisible();
  await expect(completion.getByText(jobs[3].id)).toBeVisible();
  await expect(completion.getByRole("listitem")).toHaveText([
    /1\s*Check project quota\s*Done/, /2\s*Reserve space on forge-1\s*Done/,
    /3\s*Clone Ubuntu 24.04\s*Done/, /4\s*Start the Orb\s*Done/,
  ]);
  await expect(completion.getByRole("status")).toContainText("dev-2 was created successfully.");
  await expect(completion.getByRole("status")).toContainText("Finished");
  const light = await completion.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G26/light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(completion).not.toHaveCSS("background-color", light);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G26/dark-1440.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(completion).toHaveCSS("width", "320px");
  await expect.poll(() => completion.evaluate(el => {
    const body = el.querySelector(".operations-body");
    return body.scrollWidth - body.clientWidth;
  })).toBe(0);
  await expect(close).toBeInViewport();
  await expect(view).toBeInViewport();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G26/narrow-320.png" });
  await view.press("Enter");
  await expect(row).toBeFocused();
  expect(lists).toEqual([null]);
  expect(reads).toEqual([jobs[3].id]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await list.getByRole("button", { name: "Create backup · web-1" }).click();
  await expect(list.getByRole("listitem")).toHaveText(/Write backup.*Failed.*Folder full/);
  await expect(list.getByText("req-backup-full")).toBeVisible();
  await expect(list.getByText("Finished", { exact: true })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "View operation" })).toHaveCount(0);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G26/failed-step-1440.png" });
  await list.getByRole("button", { name: "Back to operations" }).click();

  await row.click();
  await close.click();
  await expect(completion).toBeHidden();
  await expect(entry).toBeFocused();
  await entry.click();
  await row.click();
  await expect(completion).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(completion).toBeHidden();
  await expect(entry).toBeFocused();
  expect(writes).toEqual([]);
});
