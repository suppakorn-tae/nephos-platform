/* global document, innerWidth */
import { URL } from "node:url";
import { test, expect } from "@playwright/test";
const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
const node = { id, name: "cedar", role: "voter", is_leader: true, preferred_control: true, leader_rank: 1,
  health: "unreachable", down_since: "2026-12-26T10:00:00Z", stand_in_at: "2026-12-26T10:05:00Z",
  cpu_threads: 8, ram_mib: 32768, disk_device: "/dev/sda", cpu_overcommit: 2, effective_cpu_overcommit: 2,
  allocated: { millivcpu: 3000, millivcpu_limit: 12000, ram_mib: 4000, ram_limit_mib: 30000 }, joined_at: "2026-01-01T00:00:00Z" };
const session = { auth: "session", is_admin: true, expires_at: "2027-12-01T00:00:00Z", account: { id, username: "admin", display_name: "Admin", kind: "local" } };
test("read, paging, edit and stale recovery at desktop and mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
  let stale = true; const patches = [];
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: session }));
  await page.route("**/api/v1/admin/nodes**", async route => {
    const req = route.request(); const url = new URL(req.url());
    if (url.pathname.endsWith(`/nodes/${id}`)) {
      if (req.method() === "PATCH") {
        patches.push({ body: req.postDataJSON(), tag: req.headers()["if-match"] });
        if (stale) { stale = false; return route.fulfill({ status: 412, json: {} }); }
        if (patches.length === 3) return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ violations: [{ field: "/leader_rank", code: "invalid", message: "Rank is unavailable." }] }) });
        return route.fulfill({ json: { ...node, leader_rank: 3 }, headers: { ETag: '"v3"' } });
      }
      return route.fulfill({ json: node, headers: { ETag: stale ? '"v1"' : '"v2"' } });
    }
    return route.fulfill({ json: url.searchParams.has("page_token") ? { items: [{ ...node, id: "second", name: "maple", health: "ready" }], total_size: 2 } : { items: [node], total_size: 2, next_page_token: "next" } });
  });
  await page.goto("/admin/nodes/");
  await expect(page.getByText("Down for 2 hr 0 min")).toBeVisible();
  await expect(page.getByText("Unknown / 12", { exact: true })).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U12-A3/light-1440.png", fullPage: true });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U12-A3/down-node.png", fullPage: true });
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(page.getByText("maple")).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click(); await expect(page.getByText("cedar", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "View and edit cedar" }).click();
  await page.getByLabel("Leader rank").fill("3");
  await page.screenshot({ path: "/tmp/dex-forge/runs/U12-A3/edit-surface.png", fullPage: true });
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText(/This node changed/)).toBeVisible(); await expect(page.getByLabel("Leader rank")).toHaveValue("3");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  expect(patches).toEqual([{ body: { leader_rank: 3 }, tag: '"v1"' }, { body: { leader_rank: 3 }, tag: '"v2"' }]);
  await page.getByLabel("Leader rank").fill("4");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Rank is unavailable.")).toBeVisible();
  await expect(page.getByLabel("Leader rank")).toBeFocused();
  await expect(page.getByLabel("Leader rank")).toHaveValue("4");
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("dialog", { name: "Node settings" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("region", { name: "cedar · Details" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U12-A3/dark-1440.png", fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U12-A3/narrow-320.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
