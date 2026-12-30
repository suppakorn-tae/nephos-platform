// Exercises the shared chrome on real exported routes with synthetic API responses.
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { listProjectsFixture, loginFixture } from "../contract.ts";

const evidence = process.env.NEPHOS_CHROME_EVIDENCE;
const csrfToken = "chrome-csrf-fixture";
const identity = loginFixture.output.account;
const primary = {
  ...listProjectsFixture.output.items[0], name: "observatory", my_role: "owner",
  description: "Sensor data", created_by: { id: identity.id, name: identity.display_name },
};
const secondary = {
  ...primary, id: "89abcdef-0123-7456-89ab-cdef01234568", name: "archive", my_role: "viewer",
  description: "Historical records",
};
const overview = `/project/overview/?project=${primary.id}`;

function summary(project) {
  return {
    project,
    counts: { orbs: { total: 3, by_state: { running: 2, stopped: 1 } }, volumes: { total: 2 },
      backups: { total: 1 }, alerts: { total: 0 } },
    quotas: { project_id: project.id, lines: [
      { resource: "millivcpu", used: 6000, cap: 12_000, source: "project" },
      { resource: "ram_mib", used: 4096, cap: 16_384, source: "project" },
    ] },
    recent_activity: [],
  };
}

async function stubApi(page, { isAdmin = false } = {}) {
  const requests = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    requests.push({ path: pathname + search, method: request.method(), csrf: request.headers()["x-csrf-token"] });
    const project = [primary, secondary].find(candidate => pathname === `/api/v1/projects/${candidate.id}/summary`);
    if (project) return route.fulfill({ json: summary(project) });

    switch (pathname) {
    case "/api/v1/auth/session":
      return route.fulfill({ json: { ...loginFixture.output, is_admin: isAdmin, csrf_token: csrfToken } });
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...identity, is_admin: isAdmin, created_at: primary.created_at,
          sign_in: { has_password: true, has_sso: false, sso_only: false } },
        project_limit: { max_projects: 5, created_projects: 2, over_limit: false },
        can_create_projects: true,
      } });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [primary, secondary], total_size: 2 } });
    case "/api/v1/cluster/status":
      return route.fulfill({ json: { quorum: "holds", status: "healthy", voters_up: 3, voters: 3,
        nodes_up: 3, nodes: 3 } });
    case "/api/v1/events":
      return route.fulfill({ contentType: "text/event-stream", body: "data: " + JSON.stringify({
        type: "hello", at: primary.created_at, data: {},
      }) + "\n\n" });
    case "/api/v1/notifications":
      return route.fulfill({ json: { items: [], total_size: 0 } });
    case "/api/v1/auth/logout":
      return route.fulfill({ status: 204 });
    default:
      return route.fulfill({ status: 404 });
    }
  });
  return requests;
}

function bannerFor(page) {
  return page.getByRole("banner", { name: "Console" });
}

function chromeControls(banner) {
  return [
    banner.getByRole("link", { name: "Nephos home" }),
    banner.getByRole("button", { name: "Services" }),
    banner.getByRole("button", { name: /Switch project, observatory/ }),
    banner.getByRole("button", { name: /^Cluster/ }),
    banner.getByRole("button", { name: "Notifications" }),
    banner.getByRole("button", { name: "Account, Demo User" }),
  ];
}

async function screenshot(page, filename) {
  if (evidence) await page.screenshot({ path: `${evidence}/${filename}`, animations: "disabled" });
}

async function expectNoOverflow(page, banner, width) {
  await expect(banner).toHaveCSS("height", "48px");
  await expect(banner).toHaveCSS("width", `${width}px`);
  expect(await banner.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const { width, colorScheme, background, field, text, filename } of [
  { width: 1440, colorScheme: "light", background: "rgb(15, 22, 35)", field: "rgb(29, 38, 54)",
    text: "rgb(232, 236, 242)", filename: "project-light-1440.png" },
  { width: 1440, colorScheme: "dark", background: "rgb(28, 30, 33)", field: "rgb(42, 45, 49)",
    text: "rgb(232, 234, 237)", filename: "project-dark-1440.png" },
  { width: 320, colorScheme: "light", background: "rgb(15, 22, 35)", field: "rgb(29, 38, 54)",
    text: "rgb(232, 236, 242)", filename: "project-narrow-320.png" },
]) {
  test(`project chrome fits ${colorScheme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await stubApi(page, { isAdmin: true });
    await page.goto(overview);

    const banner = bannerFor(page);
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(banner).toHaveCSS("background-color", background);
    await expect(banner).toHaveCSS("color", text);
    const controls = chromeControls(banner);
    await expect(controls[1]).toHaveCSS("background-color", field);
    let right = 0;
    for (const control of controls) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(right);
      right = box.x + box.width;
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    expect(right).toBeLessThanOrEqual(width);
    await expectNoOverflow(page, banner, width);
    await expect(banner.locator('[data-slot="menu"], [data-slot="search"]')).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(primary.name);
    await controls.at(-1).blur();
    await screenshot(page, filename);

    const panels = [page.locator("#project-picker"), banner.getByRole("group", { name: "Cluster menu" }),
      banner.getByRole("region", { name: "Notifications" }), banner.getByRole("group", { name: "Account menu" })];
    for (const [index, panel] of panels.entries()) {
      // The bar opens with the logo and the Services trigger, so the panels start one stop later.
      const trigger = controls[index + 2];
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(panel).toBeVisible();
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expectNoOverflow(page, banner, width);
      if (index === 3 && width === 1440 && colorScheme === "light") {
        await expect(panel.getByRole("button", { name: "Administration" })).toBeVisible();
        await screenshot(page, "account-open-1440.png");
      }
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
    }
    // The ambient chrome reads identity and the picker only; it never reads the session
    // until an unsafe action needs the CSRF token (G11 keeps that invariant).
    const chromeReads = requests.filter(({ path }) => path === "/api/v1/auth/session"
      || path === "/api/v1/me" || path.startsWith("/api/v1/projects?page_size=50"));
    expect(chromeReads.map(({ path }) => path).sort()).toEqual([
      "/api/v1/me", "/api/v1/projects?page_size=50&order_by=name",
    ]);
    expect(requests.filter(({ method }) => method !== "GET")).toEqual([]);
  });
}

for (const isAdmin of [true, false]) {
  test(`projects directory ${isAdmin ? "shows" : "hides"} the Administration link`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await stubApi(page, { isAdmin });
    await page.goto("/projects/");
    const banner = bannerFor(page);
    const administration = banner.getByRole("link", { name: "Administration" });
    await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(2);
    const picker = banner.getByRole("button", { name: "Switch project" });
    await expect(picker).toBeEnabled();
    // Services and the project picker precede the directory controls.
    await expect(banner.getByRole("link", { name: "Nephos home" })).toHaveCount(0);
    await expect(banner.getByRole("img", { name: "Nephos" })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Services", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(picker).toBeFocused();
    await picker.blur();
    if (isAdmin) {
      await expect(administration).toHaveAttribute("href", "/admin/overview/");
      await screenshot(page, "projects-light-1440.png");
      await page.setViewportSize({ width: 320, height: 800 });
      await expectNoOverflow(page, banner, 320);
    } else {
      await expect(administration).toHaveCount(0);
    }
  });
}

test("switching projects preserves the deeper screen path and changes the project scope", async ({ page }) => {
  const requests = await stubApi(page);
  await page.goto(`/project/quotas/?project=${primary.id}&tab=activity`);
  const banner = bannerFor(page);
  await banner.getByRole("button", { name: /Switch project, observatory/ }).click();
  const picker = page.locator("#project-picker");
  await expect(picker.getByRole("button", { name: /observatory/ })).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: /archive/ }).click();
  await expect(page).toHaveURL(`/project/quotas/?project=${secondary.id}`);
  await expect(page.getByRole("heading", { name: "Quotas", level: 1 })).toBeVisible();
  await expect(banner.getByRole("button", { name: /Switch project, archive/ })).toBeVisible();
  expect(requests.filter(({ path }) => path === "/api/v1/auth/session")).toHaveLength(0);
});

test("the account menu persists theme changes and signs out with the seeded CSRF header", async ({ page }) => {
  const requests = await stubApi(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(overview);
  const trigger = bannerFor(page).getByRole("button", { name: "Account, Demo User" });
  await trigger.click();
  const account = page.getByRole("group", { name: "Account menu" });
  await expect(account.getByRole("button", { name: "Administration" })).toHaveCount(0);
  await expect(account.getByRole("button", { name: "Auto" })).toHaveAttribute("aria-pressed", "true");
  await account.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await trigger.click();
  await expect(account.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await account.getByRole("button", { name: "Auto" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in/");
  expect(requests.filter(({ method }) => method === "POST")).toEqual([
    { path: "/api/v1/auth/logout", method: "POST", csrf: csrfToken },
  ]);
});

for (const status of [401, 403]) {
  test(`project chrome shows only the logo while identity loads and after HTTP ${status}`, async ({ page }) => {
    const allowResponse = Promise.withResolvers();
    await page.route("**/api/v1/me", async route => {
      await allowResponse.promise;
      await route.fulfill({ status });
    });
    await page.goto(overview);
    const response = page.waitForResponse("**/api/v1/me");
    const banner = bannerFor(page);
    await expect(banner.getByRole("link", { name: "Nephos home" })).toBeVisible();
    // The bell is independent of identity; the picker and account menu wait for it.
    await expect(banner.getByRole("button", { name: "Notifications" })).toBeVisible();
    await expect(banner.locator('[data-slot="project"], [data-slot="account"]')).toHaveCount(0);
    allowResponse.resolve();
    expect((await response).status()).toBe(status);
    await expect(banner.locator('[data-slot="project"], [data-slot="account"]')).toHaveCount(0);
  });
}
