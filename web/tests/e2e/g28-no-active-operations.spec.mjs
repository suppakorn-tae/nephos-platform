// Exercises the exported operations entry, scoped requests, permissions and drawer states.
import { chooseOption } from "../choose-option.mjs";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const alternate = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const createdAt = "2026-12-26T04:00:00Z";
const scope = id => "?project=" + id;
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

    if (request.method() !== "GET") {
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
      const state = searchParams.get("state");
      lists.push({ token, state, size: searchParams.get("page_size"), order: searchParams.get("order_by") });
      if (control.listStatus !== 200) return problem(control.listStatus, "req-list-g23");
      const all = [...control.items, ...(control.more ?? [])].filter(item => !state || item.state === state);
      const items = token ? all.slice(1) : all.slice(0, 1);
      return route.fulfill({ json: { items, total_size: all.length,
        next_page_token: all.length > 1 && !token ? "more-jobs" : null } });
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

test("G28 filters on the server, pages, clears, and never writes", async ({ page }) => {
  const { lists, writes } = await stubApi(page, { idleStream: true, items: [jobs[2], jobs[3], { ...jobs[3], id: alternate }] });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(operations(project));
  const panel = page.getByRole("dialog", { name: "Project operations" });
  const filter = panel.getByRole("combobox", { name: "State filter" });
  await chooseOption(filter, "running");
  await expect(panel.getByRole("heading", { name: "No active operations" })).toBeVisible();
  await expect(panel.getByText("Matching jobs 0")).toBeVisible();
  await expect(panel.getByText("Clear the state filter to review completed and failed operations.")).toBeVisible();
  const clear = panel.getByRole("button", { name: "Clear filter" });
  await expect(clear).toBeFocused();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/filtered-zero-light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/filtered-zero-dark-1440.png" });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => panel.evaluate(el => el.querySelector(".operations-body").scrollWidth - el.querySelector(".operations-body").clientWidth)).toBe(0);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/filtered-zero-narrow-320.png" });
  await clear.click();
  await expect(filter).toHaveAttribute("data-value", "");
  await expect(panel.getByRole("button", { name: "Create backup · web-1" })).toBeVisible();
  await chooseOption(filter, "succeeded");
  await expect(panel.getByText("Matching jobs 2")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U08-G28/filtered-matches-1440.png" });
  await panel.getByRole("button", { name: "Load more" }).click();
  await expect(panel.getByRole("button", { name: "Create orb · dev-2" })).toHaveCount(2);
  expect(lists.map(({ state, token }) => [state, token])).toEqual([[null, null], ["running", null], [null, null], ["succeeded", null], ["succeeded", "more-jobs"]]);
  expect(lists.every(({ size, order }) => size === null && order === null)).toBe(true);
  expect(writes).toEqual([]);
});
