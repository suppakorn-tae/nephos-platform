// U41-G10 exercises the Flow 8 entry, owner callbacks and responsive search results.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-g10/";
const output = new URL("../../out/", import.meta.url);
const entryLabel = "Search resources, services and docs";
let assets;

// The G10 shell reuses ProjectScope and the toast provider; the fixture stubs the router so the
// real app-router runtime never bundles its unguarded process.env references (ReferenceError: process).
const stubNextNavigation = {
  name: "stub-next-navigation",
  setup(build) {
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      loader: "js",
      contents: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/project/overview/\"; }\nexport function useRouter() { return { push() {} }; }\n",
    }));
  },
};

test.beforeAll(async () => {
  const html = await readFile(new URL("project/overview/index.html", output), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/global-search.tsx", import.meta.url))],
    bundle: true, plugins: [stubNextNavigation], jsx: "automatic", write: false, outdir: "/virtual-g10",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeSearch", action => actions.push(action));
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.url());
    }
  });
  await page.route(/\/(?:_next\/static\/.*\.css|fonts\/[^/]+\.woff2|nephos\.svg)$/, route =>
    route.fulfill({ path: fileURLToPath(new URL(`.${new URL(route.request().url()).pathname}`, output)) }));
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Dashboard</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + query);
  const trigger = page.getByRole("button", { name: entryLabel });
  await expect(trigger).toBeVisible();
  return { actions, requests, trigger };
}

const panel = page => page.getByRole("group", { name: "Search", exact: true });
const field = page => panel(page).getByRole("combobox", { name: entryLabel });
const selected = page => panel(page).getByRole("option", { selected: true });

for (const [theme, width] of [
  ["light", 1440], ["dark", 1440], ["light", 1024], ["dark", 768], ["light", 390], ["dark", 320],
]) {
  test(`G10 groups results and restores focus at ${width}px in ${theme} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { trigger, actions } = await mount(page);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    const triggerBox = await trigger.boundingBox();
    expect(triggerBox.width).toBeGreaterThanOrEqual(44);
    await trigger.press("Enter");
    await expect(field(page)).toBeFocused();
    await field(page).fill("db");
    const list = panel(page).getByRole("listbox", { name: "Search results" });
    await expect(list.getByRole("group")).toHaveText([
      /Resources in mldb-1.*200 GiB.*5.4 GiB/, /Chartsdb-1 · CPU utilization/, /In other projectsdb-main/,
    ]);
    await expect(selected(page)).toHaveAccessibleName(/db-1 Orb/);
    await expect(panel(page).getByRole("button", { name: "Search all results for “db”" })).toBeVisible();

    const suggestions = page.locator(".global-search-suggestions");
    const box = await suggestions.boundingBox();
    const inputBox = await field(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      expect(Math.abs(inputBox.x - triggerBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(inputBox.width - triggerBox.width)).toBeLessThanOrEqual(1);
      expect(box.width).toBeGreaterThan(inputBox.width);
    }
    await expect(suggestions).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    if (width === 1440 || width === 320) {
      await page.screenshot({ path: testInfo.outputPath(`U41-G10-${theme}-${width}.png`) });
    }

    await field(page).press("ArrowDown");
    await expect(selected(page)).toHaveAccessibleName(/db-1-data/);
    await expect(field(page)).toHaveAttribute("aria-activedescendant", await selected(page).getAttribute("id"));
    await expect(field(page)).toBeFocused();
    await field(page).press("ArrowUp");
    await expect(selected(page)).toHaveAccessibleName(/db-1 Orb/);
    await field(page).press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(actions).toEqual([{ type: "query", value: "db" }]);
  });
}

test("Flow 8 slash opens search and Enter reports the exact cross-project result", async ({ page }) => {
  const { trigger, actions, requests } = await mount(page);
  await page.keyboard.press("/");
  await expect(field(page)).toBeFocused();
  await field(page).fill("db");
  await field(page).press("ArrowUp");
  await expect(selected(page)).toHaveAccessibleName(/db-main/);
  await field(page).press("Enter");
  await expect(panel(page)).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect.poll(() => actions).toEqual([{ type: "query", value: "db" }, { type: "open", value: "orb-4" }]);

  await trigger.click();
  await panel(page).getByRole("button", { name: "Search all results for “db”" }).press("Enter");
  await expect.poll(() => actions.at(-1)).toEqual({ type: "all", value: "db" });
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(panel(page)).toBeHidden();
  expect(actions).toHaveLength(3);
  expect(requests).toEqual([]);
});

test("changed scope and permissions omit unavailable hits and the search-all command", async ({ page }) => {
  const { trigger, actions } = await mount(page, "?alternate");
  await trigger.click();
  await field(page).fill("edge");
  await expect(panel(page).getByRole("group", { name: "Resources in edge" })).toBeVisible();
  await expect(panel(page).getByRole("option")).toHaveCount(1);
  await expect(panel(page).getByText("edge-private")).toHaveCount(0);
  await expect(panel(page).getByText("edge memory")).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: /search all/i })).toHaveCount(0);
  await field(page).press("ArrowDown");
  await selected(page).click();
  await expect.poll(() => actions.at(-1)).toEqual({ type: "open", value: "network-4" });
  await expect(trigger).toBeFocused();
});

test("a failed read stays in search, retries in place and can dismiss when empty", async ({ page }) => {
  const { trigger, actions } = await mount(page, "?failure");
  await trigger.click();
  await field(page).fill("unmatched");
  await expect(panel(page).getByRole("alert")).toContainText("search-fixture-42");
  await expect(panel(page).getByRole("option")).toHaveCount(0);
  await field(page).press("Tab");
  const retry = panel(page).getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(field(page)).toBeFocused();
  await expect(panel(page).getByRole("status")).toHaveText("No results. Try a different search term.");
  await expect.poll(() => actions.at(-1)).toEqual({ type: "retry", value: "unmatched" });
  await page.mouse.click(8, 425);
  await expect(panel(page)).toBeHidden();
  await expect(trigger).toBeFocused();
});
