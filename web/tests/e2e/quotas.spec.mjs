// Exercises O13 through the static export with scoped API responses.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const scope = "?project=" + projectId;
const quotaPath = "/project/quotas/" + scope;
const date = "2026-12-26T09:00:00Z";
const lines = [
  { resource: "millivcpu", used: 12000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 22528, cap: 65536, source: "project" },
  { resource: "disk_gib", used: 870, cap: null, source: "none" },
  { resource: "public_ip", used: 3, cap: 5, source: "cluster_default" },
  { resource: "orbs", used: 6, cap: null, source: "none" },
];

async function stubProject(page, overrides = {}) {
  const fixture = { name: "ml", role: "owner", lines, status: 200, ...overrides };
  const reads = [];
  const writes = [];
  await page.clock.setFixedTime(new Date(date));
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push(request.method());
      return route.fulfill({ status: 405, json: {} });
    }
    reads.push(pathname);
    const root = "/api/v1/projects/" + projectId;
    if (pathname === root + "/quotas") {
      return fixture.status === 200
        ? route.fulfill({ json: { project_id: projectId, lines: fixture.lines } })
        : route.fulfill({ status: fixture.status, headers: { "X-Request-Id": "quota-request-13" }, json: {} });
    }
    if (pathname === root + "/summary") return route.fulfill({ json: {
      project: { id: projectId, name: fixture.name, my_role: fixture.role, created_at: date },
      counts: {}, quotas: { project_id: projectId, lines: [] },
    } });
    return route.fulfill({ status: 404, json: {} });
  });
  return { fixture, reads, writes };
}

const editLink = page => page.getByRole("link", { name: "Edit quotas", exact: true });
const quotaTable = page => page.getByRole("table", { name: "Quotas" });
const quotaRow = (page, label) => quotaTable(page).getByRole("row")
  .filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });

test("an owner opens Quotas from Overview, reaches the edit handoff by keyboard and reloads safely", async ({ page }) => {
  const { reads, writes } = await stubProject(page);
  await page.goto("/project/overview/" + scope);
  await page.getByRole("link", { name: "Quotas", exact: true }).click();
  await expect(page).toHaveURL(quotaPath);
  await expect(page.getByRole("heading", { name: "Quotas", level: 1 })).toBeVisible();
  await expect(quotaTable(page).getByRole("columnheader")).toHaveText(["Resource", "Used", "Cap", "Cap comes from"]);
  await expect(quotaRow(page, "vCPU")).toContainText("12 of 32");
  await expect(quotaRow(page, "vCPU")).toContainText("Set for ml");
  await expect(quotaRow(page, "Pseudo public IPs")).toContainText("Cluster default");
  await expect(quotaRow(page, "Disk")).toContainText("870 GiB · no cap");
  await expect(quotaRow(page, "Disk").locator(".quota-meter")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Project", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(editLink(page)).toBeFocused();
  await expect(editLink(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(quotaPath + "&view=edit");
  await expect(page.getByRole("status")).toContainText("Quota editing is coming in a later update.");
  const readsBeforeReload = reads.length;
  await page.reload();
  await expect(page.getByRole("link", { name: "Back to quotas" })).toBeVisible();
  expect(reads.length).toBeGreaterThan(readsBeforeReload);
  await page.getByRole("link", { name: "Back to quotas" }).click();
  await expect(editLink(page)).toBeVisible();
  expect(writes).toEqual([]);
});

test("viewer data stays read-only even when the edit URL is opened directly", async ({ page }) => {
  const { writes } = await stubProject(page, {
    name: "integration", role: "viewer",
    lines: [
      { resource: "millivcpu", used: 1001, cap: 2000, source: "project" },
      { resource: "public_ip", used: 0, cap: 0, source: "cluster_default" },
      { resource: "cubes", used: 9, cap: null, source: "none" },
    ],
  });
  await page.goto(quotaPath + "&view=edit");
  await expect(quotaRow(page, "vCPU")).toContainText("1.001 of 2");
  await expect(quotaRow(page, "vCPU")).toContainText("Set for integration");
  await expect(quotaRow(page, "Pseudo public IPs")).toContainText("0 of 0");
  await expect(quotaRow(page, "Cubes")).toContainText("9 · no cap");
  await expect(quotaRow(page, "Cubes")).toContainText("None");
  await expect(page.getByText("Only project owners can edit quotas.")).toBeVisible();
  await expect(editLink(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to quotas" })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("a failed read can be retried into an empty list and denied access stays explicit", async ({ page }) => {
  const { fixture, writes } = await stubProject(page, { status: 500, lines: [] });
  await page.goto(quotaPath);
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Couldn’t load project quotas.");
  await expect(alert).toContainText("quota-request-13");
  await expect(editLink(page)).toHaveCount(0);
  fixture.status = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("status")).toHaveText("No quota resources to display.");

  fixture.status = 403;
  await page.reload();
  await expect(alert).toContainText("Project quotas aren’t available to you.");
  await expect(editLink(page)).toHaveCount(0);
  await expect(quotaTable(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("a missing project does not read quotas", async ({ page }) => {
  const { reads, writes } = await stubProject(page);
  await page.goto("/project/quotas/");
  await expect(page.getByRole("status")).toHaveText("Select a project to open its quotas.");
  expect(reads).toEqual([]);
  expect(writes).toEqual([]);
});

for (const [scheme, background] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`quota rows reflow at 320px in ${scheme} theme and retain keyboard access`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await stubProject(page, { name: "a-long-" + "project".repeat(12) });
    await page.goto(quotaPath);
    await expect(page.getByRole("region", { name: "Quotas" })).toHaveCSS("background-color", background);
    const usedLabel = quotaRow(page, "RAM").getByText("Used", { exact: true });
    await expect(usedLabel).toBeHidden();
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole("link", { name: "Project", exact: true }).focus();
      await page.keyboard.press("Tab");
      await expect(editLink(page)).toBeFocused();
      await expect(editLink(page)).toHaveCSS("outline-style", "solid");
    }
    await expect(usedLabel).toBeVisible();
    await expect(quotaRow(page, "RAM")).toContainText("22 of 64 GiB");
  });
}
