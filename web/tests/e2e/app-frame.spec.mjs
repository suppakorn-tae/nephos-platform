// Exercises both shared frames on exported routes with synthetic identity data.
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { loginFixture } from "../contract.ts";
import { exportedPageFiles } from "./exported-routes.mjs";

const evidence = process.env.NEPHOS_FRAME_EVIDENCE;
async function stubApi(page, status = 200) {
  const reads = [];
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    reads.push(path);
    if (path === "/api/v1/me") return status === 200 ? route.fulfill({ json: {
      account: { ...loginFixture.output.account, is_admin: true, created_at: "2025-01-01T00:00:00Z",
        sign_in: { has_password: true, has_sso: false, sso_only: false } },
      project_limit: { max_projects: 5, created_projects: 0, over_limit: false }, can_create_projects: true,
    } }) : route.fulfill({ status });
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: {
      quorum: "holds", status: "healthy", voters_up: 3, voters: 3, nodes_up: 3, nodes: 3,
    } });
    return route.fulfill({ status: 404 });
  });
  return reads;
}

for (const group of ["admin", "account"]) {
  test(`${group} export has one banner, a rail, and no bell on every page`, async ({ page }) => {
    await stubApi(page);
    const routes = (await exportedPageFiles()).filter(path => path.startsWith(group + "/"));
    expect(routes.length).toBeGreaterThan(0);
    for (const file of routes) {
      await page.goto("/" + file.replace(/index\.html$/, ""));
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("navigation", { name: group === "admin" ? "Administration navigation" : "Account navigation" })).toBeVisible();
      await expect(page.getByRole("banner").getByRole("button", { name: "Notifications" })).toHaveCount(0);
    }
  });
}

for (const { group, path, width, theme, file } of [
  { group: "admin", path: "/admin/overview/", width: 1440, theme: "light", file: "admin-light-1440.png" },
  { group: "admin", path: "/admin/overview/", width: 1440, theme: "dark", file: "admin-dark-1440.png" },
  { group: "account", path: "/account/profile/", width: 1440, theme: "light", file: "account-light-1440.png" },
  { group: "account", path: "/account/profile/", width: 320, theme: "dark", file: "account-dark-320.png" },
  { group: "admin", path: "/admin/overview/", width: 320, theme: "light" },
  { group: "account", path: "/account/profile/", width: 320, theme: "light" },
  { group: "admin", path: "/admin/overview/", width: 320, theme: "dark" },
  { group: "account", path: "/account/profile/", width: 1440, theme: "dark" },
]) {
  test(`${group} frame ${theme} at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await stubApi(page);
    await page.goto(path);
    const banner = page.getByRole("banner");
    const rail = page.getByRole("navigation", { name: group === "admin" ? "Administration navigation" : "Account navigation" });
    const account = banner.getByRole("button", { name: /Account,/ });
    await expect(account).toBeVisible();
    await expect(banner).toHaveCSS("height", "48px");
    await expect(rail).toHaveCSS("width", "56px");
    await expect(banner.getByRole("button", { name: "Notifications" })).toHaveCount(0);
    const controls = [banner.getByRole("link", { name: "Nephos home" }), banner.getByRole("button", { name: "Services" }),
      banner.getByRole("button", { name: /^Cluster/ }), account, rail.getByRole("link").first()];
    for (const control of controls) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await controls.at(-1).blur();
    if (evidence && file) await page.screenshot({ path: `${evidence}/${file}`, animations: "disabled" });
    const hrefs = await rail.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href")));
    const exported = (await exportedPageFiles()).map(file => "/" + file.replace(/index\.html$/, ""));
    expect(hrefs.every(href => exported.includes(href))).toBe(true);
  });
}

for (const status of [401, 403]) {
  test(`identity HTTP ${status} leaves account slot absent`, async ({ page }) => {
    const reads = await stubApi(page, status);
    const response = page.waitForResponse(response => response.url().endsWith("/api/v1/me"));
    await page.goto("/admin/overview/");
    await response;
    await expect(page.getByRole("banner").locator('[data-slot="account"]')).toHaveCount(0);
    await expect(page.getByRole("banner").getByRole("button", { name: "Notifications" })).toHaveCount(0);
    expect(reads.filter(path => path === "/api/v1/me")).toHaveLength(1);
  });
}
