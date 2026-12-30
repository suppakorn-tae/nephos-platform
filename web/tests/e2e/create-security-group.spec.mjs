// Exercises U21-N22 from the N21 entry under the exported dashboard styles.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n22/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-security-group.tsx", import.meta.url))],
    outdir: "test-n22", bundle: true, jsx: "automatic", write: false,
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
  await page.route("**/test-n22/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n22/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N22 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = page => page.getByRole("region", { name: /Security groups/ })
  .getByRole("button", { name: "Create group", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Create security group" });
const nameField = page => drawer(page).getByRole("textbox", { name: "Name", exact: true });
const vpcField = page => drawer(page).getByRole("combobox", { name: "VPC" });
const description = page => drawer(page).getByRole("textbox", { name: "Description" });
const submit = page => drawer(page).locator("button[type=submit]");
const cancel = page => drawer(page).getByRole("button", { name: "Cancel" });
const close = page => drawer(page).getByRole("button", { name: "Close create security group" });

async function open(page) {
  await entry(page).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(nameField(page)).toBeFocused();
}

test("U21-N22 restores focus on all exits and issues no mutations on reload", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeCreateSecurityGroup", draft => { writes.push(draft); return []; });
  await page.goto(fixturePath);
  const filter = page.getByRole("searchbox", { name: "Filter groups" });
  await filter.fill("web");

  await open(page);
  await page.keyboard.press("Tab");
  await expect(vpcField(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(description(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();
  await expect(filter).toHaveValue("web");

  for (const dismiss of [cancel, close]) {
    await open(page);
    await dismiss(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  }

  await open(page);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("U21-N22 emits the edited VPC ID and retains the full draft until explicit retry", async ({ page }) => {
  const writes = [];
  const message = "A group named metrics already exists in observability.";
  let reject;
  const rejected = new Promise(resolve => { reject = () => resolve([message]); });
  await page.exposeFunction("observeCreateSecurityGroup", draft => {
    writes.push(draft);
    return writes.length === 1 ? rejected : [];
  });
  await page.goto(fixturePath);
  await open(page);
  await nameField(page).fill("metrics");
  await chooseOption(vpcField(page), { label: "observability" });
  await description(page).fill("Collectors only");
  const expected = { name: "metrics", vpc_id: "vpc-observability", description: "Collectors only" };
  await submit(page).click();
  await expect(submit(page)).toHaveAttribute("aria-busy", "true");
  await submit(page).press("Enter");
  await expect.poll(() => writes).toEqual([expected]);
  reject();

  await expect(drawer(page).getByRole("alert").filter({ hasText: message })).toBeVisible();
  await expect(nameField(page)).toHaveValue(expected.name);
  await expect(vpcField(page)).toHaveAttribute("data-value", expected.vpc_id);
  await expect(description(page)).toHaveValue(expected.description);
  expect(writes).toEqual([expected]);

  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(writes).toEqual([expected, expected]);
});

test("U21-N22 follows changed owner values and omits entry for a viewer", async ({ page }) => {
  await page.goto(fixturePath + "?alternate");
  await open(page);
  await expect(nameField(page)).toHaveValue("field-telemetry");
  await expect(vpcField(page)).toHaveAttribute("data-value", "archive");
  await expect(description(page)).toHaveValue("Archive collectors");
  await vpcField(page).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "default" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByText("weather-orb", { exact: true })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
});

for (const scheme of ["light", "dark"]) {
  test(`U21-N22 matches the reference drawer grid in ${scheme} and fits at 320px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(fixturePath);
    await open(page);
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await page.evaluate(() => globalThis.document.fonts.ready);
    expect(await drawer(page).boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
    expect(await nameField(page).boundingBox()).toEqual({ x: 945, y: 174, width: 471, height: 32 });
    expect(await vpcField(page).boundingBox()).toEqual({ x: 945, y: 260, width: 471, height: 32 });
    expect(await description(page).boundingBox()).toEqual({ x: 945, y: 346, width: 471, height: 32 });
    expect(await submit(page).boundingBox()).toEqual({ x: 1296, y: 854, width: 120, height: 32 });
    await expect(nameField(page)).toHaveValue("sg-20260731-1950");
    await expect(vpcField(page)).toHaveAttribute("data-value", "vpc-1");
    await expect(description(page)).toHaveValue("Monitoring traffic");

    await page.setViewportSize({ width: 320, height: 640 });
    expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
    expect(await drawer(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(nameField(page)).toHaveCSS("height", "44px");
    await expect(cancel(page)).toBeInViewport();
    await expect(submit(page)).toHaveCSS("height", "44px");
    await expect(submit(page)).toBeInViewport();
  });
}
