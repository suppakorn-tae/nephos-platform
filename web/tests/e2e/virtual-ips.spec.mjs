// Exercises U23-N10 from the VPC tab through drawer and row callbacks.
import { chooseOption } from "../choose-option.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-n10/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/virtual-ips.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n10", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, query = "") {
  await page.route("**/test-n10/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-n10/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U23-N10 Virtual IPs fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
  await enter(page);
}

function enter(page) {
  return page.getByRole("link", { name: "Virtual IPs", exact: true }).press("Enter");
}

const panel = page => page.getByRole("region", { name: /Virtual IPs/ });
const createEntry = page => panel(page).getByRole("button", { name: "Create virtual IP", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Create virtual IP" });
const subnet = page => drawer(page).getByRole("combobox", { name: "Subnet" });
const address = page => drawer(page).getByRole("textbox", { name: "Address" });
const submit = page => drawer(page).getByRole("button", { name: "Create", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });

async function open(page) {
  await createEntry(page).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(subnet(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
});

test("U23-N10 restores focus after Escape, Close and Cancel and emits selected row IDs", async ({ page }) => {
  const actions = [];
  await page.exposeFunction("observeVirtualIpAction", action => { actions.push(action); return null; });
  await mount(page);
  await expect(panel(page)).toHaveAccessibleName("Virtual IPs (2)");
  await expect(page.getByRole("row").nth(1)).toContainText("10.20.1.250");
  await expect(page.getByRole("row").nth(2)).toContainText("Unheld");

  await open(page);
  await expect(subnet(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(address(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(createEntry(page)).toBeFocused();

  await open(page);
  await drawer(page).getByRole("button", { name: "Close create virtual IP" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(createEntry(page)).toBeFocused();

  await open(page);
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(createEntry(page)).toBeFocused();

  await page.getByRole("button", { name: "Edit 10.20.1.250" }).press("Enter");
  await page.getByRole("button", { name: "Delete 10.20.1.249" }).press("Enter");
  await expect.poll(() => actions).toEqual([["cancel"], ["cancel"], ["cancel"],
    ["update", "vip-held"], ["delete", "vip-unheld"]]);
});

test("U23-N10 preserves the changed draft on rejection and submits again only on explicit retry", async ({ page }) => {
  const actions = [];
  await page.exposeFunction("observeVirtualIpAction", action => {
    actions.push(action);
    return actions.length === 1 ? ["That address is already assigned."] : null;
  });
  await mount(page);
  await open(page);
  await chooseOption(subnet(page), "subnet-train-b");
  await expect(drawer(page).getByRole("checkbox", { name: "lb-1" })).toHaveCount(0);
  await address(page).fill("10.20.2.42");
  const orb = drawer(page).getByRole("checkbox", { name: "lb-3" });
  await orb.check();
  const action = ["create", { subnetId: "subnet-train-b", address: "10.20.2.42", allowedOrbIds: ["orb-lb-3"] }];
  await submit(page).click();
  await expect(drawer(page).getByRole("alert").filter({ hasText: "already assigned" })).toBeVisible();
  await expect(subnet(page)).toHaveAttribute("data-value", "subnet-train-b");
  await expect(address(page)).toHaveValue("10.20.2.42");
  await expect(orb).toBeChecked();
  expect(actions).toEqual([action]);
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(createEntry(page)).toBeFocused();
  expect(actions).toEqual([action, action]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`U23-N10 matches the drawer grid at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    if (width === 1440) {
      const { x, y, width: panelWidth } = await panel(page).boundingBox();
      expect({ x, y, width: panelWidth }).toEqual({ x: 80, y: 208, width: 1336 });
    }
    await open(page);
    await expect(subnet(page)).toHaveAttribute("data-value", "subnet-train-a");
    await expect(address(page)).toHaveValue("10.20.1.251");
    await expect(drawer(page).getByRole("checkbox", { name: "lb-1" })).toBeChecked();
    await expect(drawer(page).getByRole("checkbox", { name: "lb-2" })).toBeChecked();
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    if (width === 1440) {
      expect(await drawer(page).boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
      expect(await subnet(page).boundingBox()).toEqual({ x: 944, y: 166, width: 472, height: 32 });
      expect(await address(page).boundingBox()).toEqual({ x: 944, y: 236, width: 472, height: 32 });
      expect(await submit(page).evaluate(element => element.getBoundingClientRect().bottom)).toBe(886);
    } else {
      expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
      expect((await submit(page).boundingBox()).height).toBe(44);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
    }
    await expect(cancel(page)).toBeInViewport();
    await expect(submit(page)).toBeInViewport();
    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".virtual-ip-drawer h2", "Inter"], [".virtual-ip-address", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U23_N10_SCREENSHOTS) {
      await mkdir(env.U23_N10_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U23_N10_SCREENSHOTS, `U23-N10-${width}-${scheme}.png`) });
    }
  });
}

test("U23-N10 follows alternate data and action permissions and performs no mutation on reload", async ({ page }) => {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeVirtualIpAction", action => { actions.push(action); return null; });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?alternate");
  await expect(panel(page)).toContainText("172.22.2.3");
  await expect(panel(page)).toContainText("proxy-west");
  await expect(page.getByRole("button", { name: "Edit 172.22.2.3" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete 172.22.2.3" })).toBeVisible();
  await open(page);
  await expect(subnet(page)).toHaveAttribute("data-value", "subnet-edge");
  await expect(address(page)).toHaveValue("172.22.2.6");
  await expect(drawer(page).getByRole("checkbox", { name: "proxy-west" })).not.toBeChecked();
  await page.reload();
  await enter(page);
  await expect(drawer(page)).toHaveCount(0);
  await expect(createEntry(page)).toBeVisible();

  await mount(page, "?alternate&viewer");
  await expect(panel(page)).toContainText("172.22.2.3");
  await expect(page.getByRole("button", { name: /^(Create virtual IP|Edit |Delete )/ })).toHaveCount(0);
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);
});
