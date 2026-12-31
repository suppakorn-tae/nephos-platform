// Exercises N17 with the exported dashboard styles and a test-only owner.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n17/";
const alternateScope = {
  projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b17",
  vpcId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b24",
};
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/rename-vpc.tsx", import.meta.url))],
    outdir: "test-n17", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n17/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n17/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U19-N17 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const more = page => page.getByRole("button", { name: "More", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Rename VPC" });
const nameField = page => drawer(page).getByRole("textbox", { name: "New name" });
const save = page => drawer(page).getByRole("button", { name: "Save name", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });
const close = page => drawer(page).getByRole("button", { name: "Close rename VPC" });

async function openDetail(page) {
  await more(page).press("Enter");
  const rename = page.getByRole("menuitem", { name: "Rename", exact: true });
  await expect(rename).toBeFocused();
  await rename.press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(nameField(page)).toBeFocused();
}

test("N17 opens from the N13 row, selects the current name and leaves reload inert", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeRenameVpc", intent => { writes.push(intent); return { status: 200 }; });
  await page.goto(path + "?collection");
  const rename = page.getByRole("button", { name: "Rename train-net", exact: true });
  await rename.press("Enter");
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue("train-net");
  expect(await nameField(page).evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([0, 9]);
  await expect(save(page)).toBeDisabled();
  await nameField(page).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(save(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(rename).toBeFocused();

  for (const dismiss of [cancel, close]) {
    await rename.press("Enter");
    await nameField(page).fill("unsaved");
    await dismiss(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(rename).toBeFocused();
  }
  await rename.press("Enter");
  await expect(nameField(page)).toHaveValue("train-net");
  await nameField(page).fill("discard-on-reload");
  await page.reload();
  await expect(rename).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

for (const [status, label] of [[412, "Refresh and review"], [503, "Retry"]]) {
  test(`N17 preserves the alternate draft after ${status} and requires an explicit save after recovery`, async ({ page }) => {
    const writes = [];
    const reads = [];
    await page.exposeFunction("observeRenameVpc", intent => {
      writes.push(intent);
      return writes.length === 1 ? { status, instruction: "Check the latest VPC name.", requestId: "req-edge" } : { status: 200 };
    });
    await page.exposeFunction("refreshRenameVpc", scope => {
      reads.push(scope);
      return { name: "edge-shared", etag: '"vpc-v13"' };
    });
    await page.goto(path + "?alternate");
    await openDetail(page);
    await expect(nameField(page)).toHaveValue("edge-cache");
    await expect(drawer(page).getByText("172.22.0.0/20", { exact: true })).toBeVisible();
    await nameField(page).fill("edge-training");
    await nameField(page).press("Enter");
    const expected = { ...alternateScope, ifMatch: '"vpc-v12"', patch: { name: "edge-training" } };
    await expect(drawer(page).getByRole("alert")).toContainText("Check the latest VPC name.");
    await expect(drawer(page).getByText("Request ID req-edge")).toBeVisible();
    await expect(nameField(page)).toHaveValue("edge-training");
    await expect(save(page)).toBeDisabled();
    const recover = drawer(page).getByRole("button", { name: label, exact: true });
    await expect(recover).toBeFocused();
    expect(writes).toEqual([expected]);
    expect(reads).toEqual([]);

    await recover.press("Enter");
    await expect(drawer(page).getByText("edge-shared", { exact: true })).toBeVisible();
    await expect(nameField(page)).toHaveValue("edge-training");
    await expect(nameField(page)).toBeFocused();
    await expect(save(page)).toBeEnabled();
    expect(reads).toEqual([alternateScope]);
    expect(writes).toEqual([expected]);

    await save(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await expect(page.getByRole("heading", { name: /edge-training/ })).toBeVisible();
    expect(writes).toEqual([expected, { ...expected, ifMatch: '"vpc-v13"' }]);
  });
}

test("N17 omits both rename entry points for the alternate viewer", async ({ page }) => {
  await page.goto(path + "?alternate&viewer");
  await expect(page.getByRole("heading", { name: /edge-cache/ })).toBeVisible();
  await expect(more(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  await page.goto(path + "?collection&alternate&viewer");
  await expect(page.getByRole("rowheader", { name: "edge-cache" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename edge-cache" })).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
});

for (const [width, height, theme] of [
  [1440, 900, "light"], [1440, 900, "dark"], [1024, 768, "light"],
  [768, 768, "light"], [390, 720, "light"], [320, 640, "light"],
]) {
  test(`N17 fits ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto(path);
    await openDetail(page);
    const panel = drawer(page);
    const narrow = width < 768;
    await expect(panel).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await panel.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width, height }
      : { x: width - 520, y: 48, width: 520, height: height - 48 });
    expect(await panel.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(narrow ? width : 520);
    await expect(panel.getByText("Networking / Save name")).toBeVisible();
    await expect(panel.getByText("Current name")).toBeVisible();
    await expect(panel.getByText("train-net", { exact: true })).toBeVisible();
    await expect(panel.getByText("10.20.0.0/16", { exact: true })).toBeVisible();
    await expect(panel.getByText("The network range, subnets and connected resources stay the same.")).toBeVisible();
    await expect(nameField(page)).toHaveCSS("outline-style", "solid");
    await expect(close(page)).toBeInViewport();
    await expect(cancel(page)).toBeInViewport();
    await expect(save(page)).toBeInViewport();
    if (narrow) expect((await save(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    await nameField(page).fill("training");

    if (width === 1440 && theme === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      try {
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".rename-vpc-drawer h2", "Inter"], [".rename-vpc-context code", "IBM Plex Mono"]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
        }
      } finally {
        await session.detach();
      }
    }
    if (env.U19_N17_SCREENSHOTS && (width === 1440 || width === 320)) {
      await mkdir(env.U19_N17_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U19_N17_SCREENSHOTS, `N17-${width}-${theme}.png`) });
    }
  });
}
