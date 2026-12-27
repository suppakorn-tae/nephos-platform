// Exercises the collapsed project rail through the static dashboard export.
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { listProjectsFixture, loginFixture } from "../contract.ts";

const evidence = process.env.NEPHOS_RAIL_EVIDENCE;
const project = {
  ...listProjectsFixture.output.items[0],
  name: "telemetry", description: "Weather station readings", my_role: "owner",
};
const scopedPath = page => `/project/${page}/?project=${project.id}`;

async function stubApi(page, isAdmin = false) {
  const writes = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") writes.push(pathname);
    switch (pathname) {
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...loginFixture.output.account, is_admin: isAdmin, created_at: project.created_at },
        project_limit: { max_projects: 5, created_projects: 1, over_limit: false }, can_create_projects: true,
      } });
    case "/api/v1/auth/session":
      return route.fulfill({ json: loginFixture.output });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [project], total_size: 1 } });
    case `/api/v1/projects/${project.id}/summary`:
      return route.fulfill({ json: {
        project,
        counts: { orbs: { total: 7, by_state: { running: 5, stopped: 2 } }, volumes: { total: 4 },
          backups: { total: 3 }, alerts: { total: 1 } },
        quotas: { project_id: project.id, lines: [{ resource: "millivcpu", used: 4000, cap: 12000, source: "project" }] },
        recent_activity: [],
      } });
    case "/api/v1/cluster/status":
      return route.fulfill({ json: { quorum: "holds", status: "healthy", voters_up: 3, voters: 3, nodes_up: 3, nodes: 3 } });
    case "/api/v1/events":
      return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({
        type: "hello", at: project.created_at, data: {},
      })}\n\n` });
    case "/api/v1/notifications":
      return route.fulfill({ json: { items: [], total_size: 0 } });
    default:
      return route.fulfill({ status: 404 });
    }
  });
  return writes;
}

function railFor(page) {
  return page.getByRole("navigation", { name: "Project navigation" });
}

async function screenshot(page, filename) {
  if (evidence) await page.screenshot({ path: `${evidence}/${filename}`, animations: "disabled" });
}

async function expectNoOverflow(page, width) {
  expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(width);
  expect(await page.getByRole("banner").evaluate(banner => banner.scrollWidth)).toBe(width);
}

for (const { width, colorScheme, surface, filename } of [
  { width: 1440, colorScheme: "light", surface: "rgb(255, 255, 255)", filename: "nav-rail-light-1440.png" },
  { width: 1440, colorScheme: "dark", surface: "rgb(28, 30, 33)", filename: "nav-rail-dark-1440.png" },
  { width: 320, colorScheme: "light", surface: "rgb(255, 255, 255)", filename: "nav-rail-narrow-320.png" },
  { width: 320, colorScheme: "dark", surface: "rgb(28, 30, 33)" },
]) {
  test(`the rail leaves the page its gutter in ${colorScheme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await stubApi(page, true);
    await page.goto(scopedPath("overview"));

    const rail = railFor(page);
    const main = page.getByRole("main");
    await expect(main.getByRole("navigation", { name: "Breadcrumb" })).toContainText(project.name);
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(rail).toHaveCSS("width", "56px");
    await expect(rail).toHaveCSS("background-color", surface);
    await expect(main).toHaveCSS("padding-inline-start", width === 320 ? "16px" : "24px");
    expect((await main.boundingBox()).x).toBe(56);
    await expect(rail.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await expectNoOverflow(page, width);
    if (filename) await screenshot(page, filename);

    await rail.getByRole("link", { name: "Monitoring" }).hover();
    const tooltip = rail.getByRole("tooltip");
    await expect(tooltip).toHaveText("Monitoring");
    const box = await tooltip.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await expectNoOverflow(page, width);
    if (width === 1440 && colorScheme === "light") await screenshot(page, "nav-rail-tooltip.png");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(tooltip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();

    await rail.getByRole("link", { name: "Audit log" }).focus();
    await expect(tooltip).toHaveText("Audit log");
  });
}

test("keyboard reaches all items in order, including unavailable services", async ({ page }) => {
  const writes = await stubApi(page);
  await page.goto(scopedPath("overview"));
  const rail = railFor(page);
  const account = page.getByRole("banner").getByRole("button", { name: /^Account,/ });
  await account.focus();

  const groups = {
    "Project pages": ["Overview", "Operations", "Settings"],
    Compute: ["Orbs", "Sparks", "Cubes"],
    Storage: ["Volumes", "Backups"], Networking: ["VPC", "DNS"],
    Observability: ["Monitoring", "Audit log"], Management: ["Project", "Identity"],
    Administration: ["Cluster"],
  };
  const unavailable = new Set(["Sparks", "Cubes", "Cluster"]);
  await expect(rail.getByRole("listitem")).toHaveCount(15);
  for (const [group, names] of Object.entries(groups)) {
    const list = rail.getByRole("list", { name: group, exact: true });
    for (const name of names) {
      const disabled = unavailable.has(name);
      const control = list.getByRole(disabled ? "button" : "link", { name, exact: true });
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
      await expect(control).toHaveCSS("outline-color", "rgb(138, 180, 248)");
      await expect(rail.getByRole("tooltip")).toContainText(name);
      if (disabled) {
        await expect(control).toBeDisabled();
        await expect(control).toHaveAccessibleDescription("Unavailable");
        await expect(rail.getByRole("tooltip")).toContainText("Unavailable");
        await control.press("Enter");
        await control.press("Space");
        await expect(page).toHaveURL(scopedPath("overview"));
      }
    }
  }
  await page.keyboard.press("Escape");
  await expect(rail.getByRole("button", { name: "Cluster" })).toBeFocused();
  await expect(rail.getByRole("tooltip")).toHaveCount(0);
  for (const name of unavailable) {
    const control = rail.getByRole("button", { name, exact: true });
    await expect(control).not.toHaveAttribute("href");
    await control.click({ force: true });
    await expect(page).toHaveURL(scopedPath("overview"));
  }
  expect(writes).toEqual([]);
});

test("the links use exported destinations and carry only project scope", async ({ page, request }) => {
  await stubApi(page, true);
  await page.goto(`${scopedPath("overview")}&id=old-resource&tab=activity&view=edit`);
  const rail = railFor(page);
  const projectLinks = {
    Overview: "overview", Operations: "operations", Settings: "settings", Orbs: "orbs", Volumes: "volumes",
    Backups: "backups", VPC: "vpcs", DNS: "dns", Monitoring: "metrics", "Audit log": "activity",
    Project: "quotas", Identity: "members",
  };
  const links = { ...Object.fromEntries(Object.entries(projectLinks).map(([name, path]) => [name, scopedPath(path)])),
    Cluster: "/admin/overview/" };
  await expect(rail.getByRole("link")).toHaveCount(Object.keys(links).length);
  for (const [name, path] of Object.entries(links)) {
    await expect(rail.getByRole("link", { name, exact: true })).toHaveAttribute("href", path);
    expect((await request.get(path)).status(), path).toBe(200);
  }
  await rail.getByRole("link", { name: "Settings" }).press("Enter");
  await expect(page).toHaveURL(scopedPath("settings"));
  await expect(rail.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await expect(rail.locator("[aria-current]")).toHaveCount(1);
  await page.goBack();
  await expect(rail.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
});

test("the project layout keeps a current rail on direct loads", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await stubApi(page);
  for (const [path, label] of Object.entries({
    overview: "Overview", members: "Identity", quotas: "Project", settings: "Settings", operations: "Operations",
  })) {
    await test.step(path, async () => {
      await page.goto(`/project/${path}/`);
      // Operations opens a modal on load, so background landmarks may be inert.
      const rail = page.locator('nav[aria-label="Project navigation"]');
      await expect(rail).toHaveCSS("width", "56px");
      const current = rail.locator('[aria-current="page"]');
      await expect(current).toHaveAttribute("aria-label", label);
      expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(320);
    });
  }
  // Admin and account routes carry their own frame and rail now, not the project one.
  for (const [path, label] of [["/account/profile/", "Account navigation"], ["/admin/overview/", "Administration navigation"]]) {
    await page.goto(path);
    await expect(page.locator(`nav[aria-label="${label}"]`)).toHaveCSS("width", "56px");
    await expect(page.getByRole("banner", { name: "Console" })).toHaveCount(1);
  }
});
