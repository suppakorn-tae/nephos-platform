// Exercises O13 and O14 through the static export with scoped API responses.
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
  const fixture = { name: "ml", role: "owner", lines, status: 200, etag: '"quota-1"', patch: async () => {}, ...overrides };
  const reads = [];
  const writes = [];
  await page.clock.setFixedTime(new Date(date));
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const root = "/api/v1/projects/" + projectId;
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), pathname, etag: request.headers()["if-match"],
        contentType: request.headers()["content-type"], body: request.postDataJSON() });
      const result = request.method() === "PATCH" && pathname === root + "/quotas" && await fixture.patch();
      return route.fulfill(result || { status: 405, json: {} });
    }
    reads.push(pathname);
    if (pathname === root + "/quotas") {
      return fixture.status === 200
        ? route.fulfill({ headers: fixture.etag ? { ETag: fixture.etag } : {},
          json: { project_id: projectId, lines: fixture.lines } })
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
const editor = page => page.getByRole("dialog", { name: /^Edit quotas for / });
const cap = (page, name) => editor(page).getByRole("textbox", { name, exact: true });
const cpu = page => cap(page, "vCPU · up to 3 decimal places");
const save = page => editor(page).getByRole("button", { name: "Save", exact: true });
const quotaTable = page => page.getByRole("table", { name: "Quotas" });
const quotaRow = (page, label) => quotaTable(page).getByRole("row")
  .filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });

test("an owner reaches O14 by keyboard, reloads safely and cancels without a write", async ({ page }) => {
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
  await expect(editor(page)).toContainText("Only owners can change these.");
  await expect(cpu(page)).toBeFocused();
  await expect(cpu(page)).toHaveValue("32");
  await expect(cap(page, "RAM")).toHaveValue("64");
  await expect(cap(page, "Pseudo public IPs")).toHaveValue("");
  await expect(cap(page, "Orbs")).toHaveAttribute("readonly", "");
  await expect(editor(page)).toContainText("Empty: use the cluster default, no cap.");
  await expect(editor(page)).toContainText("Empty: use the cluster default, 5.");
  await expect(editor(page)).toContainText("Empty: no cap.");
  const readsBeforeReload = reads.length;
  await page.reload();
  await expect(editor(page)).toBeVisible();
  expect(reads.length).toBeGreaterThan(readsBeforeReload);
  await cpu(page).fill("51");
  await editor(page).getByRole("button", { name: "Increase vCPU", exact: true }).click();
  await expect(cpu(page)).toHaveValue("52");
  await editor(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL(quotaPath);
  await expect(editLink(page)).toBeFocused();
  await editLink(page).click();
  await expect(cpu(page)).toHaveValue("32");
  await page.keyboard.press("Escape");
  await expect(editLink(page)).toBeFocused();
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
  await expect(editor(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("opening the drawer rechecks ownership after the table was loaded", async ({ page }) => {
  const { fixture, writes } = await stubProject(page);
  await page.goto(quotaPath);
  await expect(editLink(page)).toBeVisible();
  fixture.role = "member";
  await editLink(page).click();
  await expect(page.getByText("Only project owners can edit quotas.")).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  await expect(editLink(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

function problem(status, violations = []) {
  return { status, contentType: "application/problem+json", json: { violations } };
}

test("the owner sends one ETagged merge patch with only changed caps and sees the updated table", async ({ page }) => {
  const { fixture, writes } = await stubProject(page, { lines: [
    { resource: "millivcpu", used: 1024, cap: 8000, source: "project" },
    { resource: "ram_mib", used: 729, cap: 12288, source: "project" },
    { resource: "disk_gib", used: 17, cap: 30, source: "project" },
    { resource: "public_ip", used: 0, cap: 5, source: "cluster_default" },
  ] });
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  fixture.patch = () => response;
  await page.goto(quotaPath + "&view=edit");
  await expect(cap(page, "Orbs")).toHaveCount(0);
  await cpu(page).fill("8.5000");
  await save(page).click();
  await expect(cpu(page)).toBeFocused();
  await expect(cpu(page)).toHaveAccessibleDescription(/Use up to 3 decimal places/);
  expect(writes).toEqual([]);
  await cpu(page).fill("8.501");
  await cap(page, "RAM").fill("12.25");
  await cap(page, "Disk").fill("");
  await cap(page, "Pseudo public IPs").fill("0");
  await save(page).click();
  await expect(editor(page).getByRole("button", { name: "Saving…" })).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({ method: "PATCH", pathname: "/api/v1/projects/" + projectId + "/quotas",
    etag: '"quota-1"', contentType: "application/merge-patch+json",
    body: { millivcpu: 8501, ram_mib: 12544, disk_gib: null, public_ip: 0 } });
  finish({ headers: { ETag: '"quota-2"' }, json: { project_id: projectId, lines: [
    { ...fixture.lines[0], cap: 8501 }, { ...fixture.lines[1], cap: 12544 },
    { ...fixture.lines[2], cap: 50, source: "cluster_default" }, { ...fixture.lines[3], cap: 0, source: "project" },
  ] } });
  await expect(page).toHaveURL(quotaPath);
  await expect(quotaRow(page, "vCPU")).toContainText("1.024 of 8.501");
  await expect(quotaRow(page, "Disk")).toContainText("17 of 50 GiB");
  await expect(quotaRow(page, "Pseudo public IPs")).toContainText("0 of 0");
  await expect(page.getByText("Quotas saved.")).toBeVisible();
  expect(writes).toHaveLength(1);
});

test("a stale save refreshes the tag and untouched caps while preserving the proposed cap", async ({ page }) => {
  const { fixture, reads, writes } = await stubProject(page);
  fixture.patch = () => {
    if (writes.length === 1) {
      fixture.etag = '"quota-2"';
      fixture.lines = [{ ...lines[0], cap: 48000 }, { ...lines[1], cap: 98304 }, ...lines.slice(2)];
      return problem(412);
    }
    return { json: { project_id: projectId, lines: [{ ...fixture.lines[0], cap: 50008 }, ...fixture.lines.slice(1)] } };
  };
  await page.goto(quotaPath + "&view=edit");
  await cpu(page).fill("50.008");
  await save(page).click();
  await expect(editor(page)).toContainText("Review the current caps and your draft before saving again.");
  await expect(editor(page)).toContainText("Used: 12 · Cap: 48 · Set for ml");
  await expect(cpu(page)).toHaveValue("50.008");
  await expect(cap(page, "RAM")).toHaveValue("96");
  expect(reads.filter(path => path.endsWith("/quotas"))).toHaveLength(2);
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toEqual({ millivcpu: 50008 });
  await save(page).click();
  await expect(quotaRow(page, "vCPU")).toContainText("12 of 50.008");
  expect(writes.map(({ etag, body }) => [etag, body])).toEqual([
    ['"quota-1"', { millivcpu: 50008 }], ['"quota-2"', { millivcpu: 50008 }],
  ]);
});

test("422 shows all violations, focuses the first invalid field and keeps edits for correction", async ({ page }) => {
  const { fixture, writes } = await stubProject(page);
  const violation = (field, message) => ({ field, message, code: "INVALID_ARGUMENT" });
  fixture.patch = () => problem(422, [violation("/ram_mib", "RAM is below the allowed cap."),
    violation("/millivcpu", "vCPU is below the allowed cap."), violation("/other", "Check the quota policy.")]);
  await page.goto(quotaPath + "&view=edit");
  await cpu(page).fill("2.124");
  await cap(page, "RAM").fill("14.25");
  await save(page).click();
  await expect(cpu(page)).toBeFocused();
  await expect(cpu(page)).toHaveAccessibleDescription(/vCPU is below the allowed cap/);
  await expect(cap(page, "RAM")).toHaveAccessibleDescription(/RAM is below the allowed cap/);
  await expect(editor(page).getByRole("alert")).toHaveText("Check the quota policy.");
  await expect(cpu(page)).toHaveValue("2.124");
  await expect(cap(page, "RAM")).toHaveValue("14.25");
  await cpu(page).fill("20.124");
  await expect(cpu(page)).not.toHaveAttribute("aria-invalid");
  await expect(cap(page, "RAM")).toHaveAttribute("aria-invalid", "true");
  expect(writes).toHaveLength(1);
});

test("refresh after a stale save removes edit access when ownership has changed", async ({ page }) => {
  const { fixture, writes } = await stubProject(page);
  fixture.patch = () => {
    fixture.role = "member";
    return problem(412);
  };
  await page.goto(quotaPath + "&view=edit");
  await cpu(page).fill("42");
  await save(page).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(editLink(page)).toHaveCount(0);
  await expect(quotaTable(page)).toBeVisible();
  expect(writes).toHaveLength(1);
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
  // Identity and the project list belong to the shared chrome, not to this screen's reads.
  const chromeReads = ["/api/v1/me", "/api/v1/projects", "/api/v1/cluster/status"];
  expect(reads.filter(path => !chromeReads.includes(path))).toEqual([]);
  expect(reads.every(path => chromeReads.includes(path))).toBe(true);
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
      // The rail also carries a service named "Project"; scope to the breadcrumb.
      await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Project", exact: true }).focus();
      await page.keyboard.press("Tab");
      await expect(editLink(page)).toBeFocused();
      await expect(editLink(page)).toHaveCSS("outline-style", "solid");
    }
    await expect(usedLabel).toBeVisible();
    await expect(quotaRow(page, "RAM")).toContainText("22 of 64 GiB");
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveCSS("background-color", background);
    await expect(cpu(page)).toBeFocused();
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => editor(page).evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(save(page)).toBeInViewport();
    }
  });
}
