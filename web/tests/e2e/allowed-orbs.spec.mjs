// Exercises U23-N30 from the VIP Edit action and captures the rendered drawer.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n30/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/allowed-orbs.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-n30", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, query = "") {
  await page.route("**/test-n30/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-n30/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U23-N30 Allowed Orbs fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
}

const entry = (page, address = "10.20.1.250") => page.getByRole("button", { name: `Edit ${address}` });
const drawer = page => page.getByRole("dialog", { name: "Allowed Orbs" });
const picker = page => drawer(page).getByRole("button", { name: "Allowed Orbs", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });
const save = page => drawer(page).getByRole("button", { name: "Save changes" });
const close = page => drawer(page).getByRole("button", { name: "Close Allowed Orbs" });
const diagram = page => drawer(page).getByRole("group", { name: "Virtual IP and Orbs" });

async function open(page, address) {
  await entry(page, address).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(picker(page)).toBeFocused();
}

test("U23-N30 sends the edited merge patch only on explicit save and preserves a rejected draft", async ({ page }) => {
  const actions = [];
  let finishSave;
  await page.exposeFunction("observeAllowedOrbsAction", action => {
    actions.push(action);
    if (action[0] === "save" && !finishSave) return new Promise(resolve => { finishSave = resolve; });
    return null;
  });
  await mount(page);
  await open(page);
  await expect(picker(page)).toHaveAttribute("aria-expanded", "false");
  await expect(picker(page)).toHaveAccessibleDescription("lb-1, lb-2 Only selected Orbs on this subnet may hold the virtual IP.");
  await expect(picker(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveAttribute("aria-expanded", "true");
  const first = drawer(page).getByRole("checkbox", { name: "lb-1" });
  const second = drawer(page).getByRole("checkbox", { name: "lb-2" });
  const third = drawer(page).getByRole("checkbox", { name: "lb-3" });
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await expect(third).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(first).not.toBeChecked();
  await third.check();
  await expect(diagram(page)).toContainText("Current holderlb-1");
  await expect(diagram(page).getByRole("listitem")).toHaveText(["Current holderlb-1", "Allowedlb-2", "Allowedlb-3"]);
  await expect.poll(() => actions).toEqual([["edit", "vip-held"]]);

  const update = ["save", { projectId: "project-ml", vipId: "vip-held", ifMatch: '"train-version"',
    body: { allowed_workload_ids: ["orb-lb-2", "orb-lb-3"] } }];
  await save(page).press("Enter");
  await expect(save(page)).toHaveAttribute("aria-busy", "true");
  await expect(save(page)).toBeFocused();
  await expect(picker(page)).toBeDisabled();
  await save(page).press("Enter");
  await expect.poll(() => actions).toEqual([["edit", "vip-held"], update]);
  finishSave(["The service is temporarily unavailable. Try again."]);
  await expect(drawer(page).getByRole("alert")).toContainText("The service is temporarily unavailable.");
  await expect(first).not.toBeChecked();
  await expect(third).toBeChecked();
  await save(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(actions).toEqual([["edit", "vip-held"], update, update]);
});

test("U23-N30 uses the selected VIP and permissions and reload emits no mutation", async ({ page }) => {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeAllowedOrbsAction", action => { actions.push(action); return null; });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?alternate");
  const address = "172.22.2.3";
  await open(page, address);
  await expect(drawer(page).getByRole("definition")).toHaveText([address, "edge-a", "nobody"]);
  await expect(diagram(page).getByRole("listitem")).toHaveText(["Allowedproxy-west"]);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page, address)).toBeFocused();
  await open(page, address);
  await close(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page, address)).toBeFocused();
  await open(page, address);
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page, address)).toBeFocused();
  await open(page, address);
  await page.reload();
  await expect(entry(page, address)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByRole("rowheader", { name: address })).toBeVisible();
  await expect(entry(page, address)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  const edit = ["edit", "vip-edge"];
  const exit = ["cancel"];
  expect(actions).toEqual([edit, exit, edit, exit, edit, exit, edit]);
  expect(requests).toEqual([]);
});

for (const [width, height, scheme, name] of [
  [1440, 900, "light", "light"], [1440, 900, "dark", "dark"], [320, 640, "light", "320"],
]) {
  test(`U23-N30 matches the reference layout at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    const opener = entry(page);
    await opener.click();
    await expect(drawer(page)).toBeVisible();
    await expect(picker(page)).toBeVisible();
    await expect(cancel(page)).toBeInViewport();
    await expect(save(page)).toBeInViewport();
    await expect(close(page)).toBeVisible();
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const narrow = width === 320;
    expect(await drawer(page).boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 640 } : { x: 920, y: 48, width: 520, height: 852 });
    const address = await diagram(page).locator(".allowed-orbs-address").boundingBox();
    const holder = await diagram(page).getByRole("listitem").first().boundingBox();
    if (narrow) {
      expect(holder.x).toBe(address.x);
      expect(holder.y).toBeGreaterThan(address.y + address.height);
      expect((await save(page).boundingBox()).height).toBe(44);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
    } else {
      const pick = await picker(page).boundingBox();
      expect({ x: pick.x, width: pick.width, height: pick.height }).toEqual({ x: 944, width: 472, height: 32 });
      expect(Math.abs(pick.y - 258)).toBeLessThan(8);
      expect(Math.abs(holder.y - 445)).toBeLessThan(12);
      expect(holder.x).toBeGreaterThan(address.x + address.width);
      expect(await save(page).evaluate(element => element.getBoundingClientRect().bottom)).toBe(886);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".allowed-orbs-drawer h2", "Inter"], [".allowed-orbs-address code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U23_N30_SCREENSHOTS) {
      await mkdir(env.U23_N30_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U23_N30_SCREENSHOTS, `N30-${name}.png`) });
    }
  });
}
