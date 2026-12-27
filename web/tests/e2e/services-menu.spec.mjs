// Exercises G7 inside the production project chrome with synthetic project data.
import process from "node:process";
import { URL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { listProjectsFixture, loginFixture } from "../contract.ts";

const evidence = process.env.NEPHOS_SERVICES_EVIDENCE;
const project = {
  ...listProjectsFixture.output.items[0], name: "field-notes", description: "Sensor readings",
  created_by: { id: loginFixture.output.account.id, name: loginFixture.output.account.display_name },
};
const overview = `/project/overview/?project=${project.id}`;
const recentKey = "nephos.services.recent";
const favoritesKey = "nephos.services.favorites";

async function stubApi(page, isAdmin = true) {
  const writes = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") writes.push(`${request.method()} ${pathname}`);
    if (pathname === `/api/v1/projects/${project.id}/summary`) {
      return route.fulfill({ json: {
        project, counts: { orbs: { total: 4, by_state: { running: 3, stopped: 1 } },
          volumes: { total: 3 }, backups: { total: 2 }, alerts: { total: 0 } },
        quotas: { project_id: project.id, lines: [
          { resource: "millivcpu", used: 8000, cap: 16000, source: "project" },
          { resource: "ram_mib", used: 6144, cap: 16384, source: "project" },
        ] }, recent_activity: [],
      } });
    }
    switch (pathname) {
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...loginFixture.output.account, is_admin: isAdmin, created_at: project.created_at },
        project_limit: { max_projects: 5, created_projects: 1, over_limit: false }, can_create_projects: true,
      } });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [project], total_size: 1 } });
    case "/api/v1/cluster/status":
      return route.fulfill({ json: {
        quorum: "holds", status: "healthy", voters_up: 3, voters: 3, nodes_up: 3, nodes: 3,
      } });
    case "/api/v1/notifications":
      return route.fulfill({ json: { items: [], total_size: 0 } });
    case "/api/v1/events":
      return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({
        type: "hello", at: project.created_at, data: {},
      })}\n\n` });
    default:
      return route.fulfill({ status: 404 });
    }
  });
  return writes;
}

function menu(page) {
  const banner = page.getByRole("banner", { name: "Console" });
  const trigger = banner.getByRole("button", { name: "Services", exact: true });
  const panel = page.getByRole("group", { name: "Services menu" });
  return {
    banner, trigger, panel,
    search: panel.getByRole("searchbox", { name: "Search services and features" }),
    all: panel.getByRole("region", { name: "All services" }),
    recent: panel.getByRole("region", { name: "Recently visited" }),
    favorites: panel.getByRole("region", { name: "Favorites" }),
  };
}

async function openMenu(page) {
  const controls = menu(page);
  await controls.trigger.click();
  await expect(controls.search).toBeFocused();
  return controls;
}

async function screenshot(page, file) {
  if (evidence) await page.screenshot({ path: `${evidence}/${file}`, animations: "disabled" });
}

test("the search filters descriptions, hides empty shortcut groups and announces no matches", async ({ page }) => {
  await stubApi(page);
  await page.goto(overview);
  const { trigger, search, all, recent, favorites } = await openMenu(page);
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(recent).toHaveCount(0);
  await expect(favorites).toHaveCount(0);
  await expect(all.getByRole("heading", { level: 3 })).toHaveText([
    "Compute", "Storage", "Networking", "Observability", "Management", "Administration",
  ]);
  await search.pressSequentially("SnAp");
  await expect(all.getByRole("link")).toHaveText([/Volumes.*Disks and snapshots/]);
  await expect(all.getByRole("heading", { level: 3 })).toHaveText(["Storage"]);
  await search.fill("no such service");
  await expect(all.getByRole("status")).toHaveText("No services match");
  await expect(all.getByRole("link")).toHaveCount(0);
});

test("favorites persist in both directions and filtering keeps the shortcuts in sync", async ({ page }) => {
  await stubApi(page);
  await page.goto(overview);
  const { search, all, favorites } = await openMenu(page);
  const star = all.getByRole("button", { name: "Favorite Backups" });
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(favorites.getByRole("link", { name: "Backups" })).toBeVisible();
  await search.fill("dns");
  await expect(favorites).toHaveCount(0);
  await page.reload();
  await openMenu(page);
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(favorites.getByRole("link", { name: "Backups" })).toBeVisible();
  await star.click();
  await expect(favorites).toHaveCount(0);
  await page.reload();
  await openMenu(page);
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await expect(favorites).toHaveCount(0);
});

test("only exported destinations are linked and unavailable rows are inert", async ({ page, request }) => {
  await stubApi(page);
  await page.goto(overview);
  await expect(menu(page).banner.getByRole("button", { name: /Account,/ })).toBeVisible();
  const { all, recent } = await openMenu(page);
  const links = {
    Orbs: `/project/orbs/?project=${project.id}`, Volumes: `/project/volumes/?project=${project.id}`,
    Backups: `/project/backups/?project=${project.id}`, VPC: `/project/vpcs/?project=${project.id}`,
    DNS: `/project/dns/?project=${project.id}`, Monitoring: `/project/metrics/?project=${project.id}`,
    "Audit log": `/project/activity/?project=${project.id}`, Project: `/project/quotas/?project=${project.id}`,
    Identity: `/project/members/?project=${project.id}`, Cluster: "/admin/overview/",
  };
  await expect(all.getByRole("link")).toHaveCount(Object.keys(links).length);
  for (const [name, href] of Object.entries(links)) {
    await expect(all.getByRole("link", { name: new RegExp(`^${name}\\b`) })).toHaveAttribute("href", href);
    expect((await request.get(href)).status(), href).toBe(200);
  }
  for (const name of ["Sparks", "Cubes", "Peering", "Tailscale", "Cloudflare"]) {
    await expect(all.getByRole("link", { name: new RegExp(`^${name}\\b`) })).toHaveCount(0);
    const row = all.getByRole("button", { name: new RegExp(`^${name}\\b`) });
    await expect(row).toBeDisabled();
    await expect(row.getByText("Unavailable", { exact: true })).toBeVisible();
    await row.press("Enter");
    await row.click({ force: true });
    await expect(page).toHaveURL(overview);
  }
  await expect(recent).toHaveCount(0);
});

test("keyboard opens on search, follows catalogue order and restores focus on dismissal", async ({ page }) => {
  await stubApi(page);
  await page.goto(overview);
  const { banner, trigger, panel, search, all } = menu(page);
  await expect(banner.getByRole("button", { name: /Switch project, field-notes/ })).toBeVisible();
  for (const control of [banner.getByRole("link", { name: "Nephos home" }), trigger]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await expect(trigger).toHaveCSS("outline-color", "rgb(138, 180, 248)");
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  for (const control of [all.getByRole("link", { name: "Orbs" }), all.getByRole("button", { name: "Sparks" })]) {
    await page.keyboard.press("ArrowDown");
    await expect(control).toBeFocused();
  }
  await page.keyboard.press("ArrowUp");
  await expect(all.getByRole("link", { name: "Orbs" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(all.getByRole("button", { name: "Favorite Orbs" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Tab");
  await expect(banner.getByRole("button", { name: /Switch project, field-notes/ })).toBeFocused();

  await trigger.press("Space");
  await expect(search).toBeFocused();
  await page.mouse.click(4, 400);
  await expect(panel).toBeHidden();
  await trigger.press("ArrowDown");
  await expect(search).toBeFocused();
  await search.fill("snap");
  await search.press("ArrowDown");
  await expect(all.getByRole("link", { name: "Volumes" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/project/volumes/?project=${project.id}`);
});

test("recent visits are distinct, ordered by activation and capped at five", async ({ page }) => {
  await stubApi(page);
  for (const [name, path] of [["Orbs", "orbs"], ["Volumes", "volumes"], ["Backups", "backups"],
    ["VPC", "vpcs"], ["DNS", "dns"], ["Monitoring", "metrics"], ["Volumes", "volumes"]]) {
    await page.goto(overview);
    const { all } = await openMenu(page);
    await all.getByRole("link", { name: new RegExp(`^${name}\\b`) }).click();
    await expect(page).toHaveURL(`/project/${path}/?project=${project.id}`);
  }
  await page.goto(overview);
  const { recent } = await openMenu(page);
  await expect(recent.getByRole("link")).toHaveText(["Volumes", "Monitoring", "DNS", "VPC", "Backups"]);
});

test("opening and reloading the popover perform no writes", async ({ page }) => {
  const writes = await stubApi(page);
  await page.addInitScript(() => {
    globalThis.serviceStorageWrites = [];
    const setItem = globalThis.Storage.prototype.setItem;
    globalThis.Storage.prototype.setItem = function (key, value) {
      globalThis.serviceStorageWrites.push(key);
      return setItem.call(this, key, value);
    };
  });
  await page.goto(overview);
  const { trigger } = await openMenu(page);
  expect(await page.evaluate(() => globalThis.serviceStorageWrites)).toEqual([]);
  await page.reload();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await openMenu(page);
  expect(await page.evaluate(() => globalThis.serviceStorageWrites)).toEqual([]);
  expect(writes).toEqual([]);
});

for (const method of ["getItem", "setItem"]) {
  test(`services remain usable when localStorage.${method} throws`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await stubApi(page, false);
    await page.addInitScript(method => {
      const original = globalThis.Storage.prototype[method];
      globalThis.Storage.prototype[method] = function (key, ...args) {
        if (key.startsWith("nephos.services.")) throw new globalThis.DOMException("Storage blocked", "SecurityError");
        return original.call(this, key, ...args);
      };
    }, method);
    await page.goto(overview);
    const { all, recent, favorites, search } = await openMenu(page);
    await expect(all.getByRole("button", { name: /^Cluster\b/ })).toBeDisabled();
    await all.getByRole("button", { name: "Favorite Orbs" }).click();
    await expect(favorites).toHaveCount(0);
    await expect(recent).toHaveCount(0);
    await search.fill("orbs");
    await all.getByRole("link", { name: "Orbs" }).click();
    await expect(page).toHaveURL(`/project/orbs/?project=${project.id}`);
    expect(errors).toEqual([]);
  });
}

for (const [width, colorScheme, surface, filename] of [
  [1440, "light", "rgb(255, 255, 255)", "services-menu-light-1440.png"],
  [1440, "dark", "rgb(28, 30, 33)", "services-menu-dark-1440.png"],
  [320, "light", "rgb(255, 255, 255)", "services-menu-narrow-320.png"],
  [320, "dark", "rgb(28, 30, 33)", null],
]) {
  test(`the open menu fits ${colorScheme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await stubApi(page);
    await page.addInitScript(({ recentKey, favoritesKey }) => {
      globalThis.localStorage.setItem(recentKey, JSON.stringify(["orbs", "monitoring", "vpc", "backups"]));
      globalThis.localStorage.setItem(favoritesKey, JSON.stringify(["orbs", "monitoring"]));
    }, { recentKey, favoritesKey });
    await page.goto(overview);
    await expect(menu(page).banner.getByRole("button", { name: /Account,/ })).toBeVisible();
    const { banner, panel, search, recent, favorites } = await openMenu(page);
    await expect(recent.getByRole("link")).toHaveCount(4);
    await expect(favorites.getByRole("link")).toHaveCount(2);
    await expect(panel).toHaveCSS("background-color", surface);
    const { x, y, width: panelWidth, height } = await panel.boundingBox();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + panelWidth).toBeLessThanOrEqual(width);
    expect(y + height).toBeLessThanOrEqual(page.viewportSize().height);
    for (const element of [banner, panel, page.locator("html")]) {
      expect(await element.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    }
    if (width === 1440) {
      expect(await panel.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0);
    }
    const triggerBounds = await banner.getByRole("button", { name: "Services", exact: true }).boundingBox();
    const switcherBounds = await banner.getByRole("button", { name: /Switch project, field-notes/ }).boundingBox();
    expect(triggerBounds.x + triggerBounds.width).toBeLessThanOrEqual(switcherBounds.x);
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => {}));
    if (filename) await screenshot(page, filename);
    const { violations } = await new AxeBuilder({ page }).include(".services-menu-panel").analyze();
    expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    if (width === 1440 && colorScheme === "light") {
      await search.fill("snap");
      await screenshot(page, "services-menu-filtered-1440.png");
    }
  });
}
