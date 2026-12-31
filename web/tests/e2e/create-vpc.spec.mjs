// Exercises N2 through the real N1 entry using the static export's dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n2/";
const drawer = page => page.getByRole("dialog", { name: "Create VPC" });
const create = parent => parent.getByRole("button", { name: "Create VPC", exact: true });
const field = (page, name) => drawer(page).getByRole("textbox", { name, exact: true });
const submitted = page => page.evaluate(() => JSON.parse(globalThis.sessionStorage.getItem("n2-submission")));
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-vpc.tsx", import.meta.url))],
    outdir: "test-n2", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => { throw error; });
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N2 Create VPC fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

async function capture(page, name) {
  if (env.U19_N2_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N2_SCREENSHOTS, `N2-${name}.png`), animations: "disabled" });
  }
}

test("N2 opens over N1, uses both themes and restores focus without a write", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.goto(path);
  const modal = drawer(page);
  const filter = page.getByRole("searchbox", { name: "Filter by name or range" });
  await expect(modal).toHaveCount(0);
  await create(page).press("Enter");
  await expect(modal).toHaveAccessibleDescription("Owned by ml. You can share it into other projects later.");
  await expect(field(page, "Name")).toBeFocused();
  await expect(field(page, "Name")).toHaveValue("vpc-20260731-1950");
  await page.keyboard.press("Tab");
  await expect(field(page, "Range")).toBeFocused();
  await expect(field(page, "Range")).toHaveValue("10.30.0.0/16");
  await expect(field(page, "Range")).toHaveAccessibleDescription("Free: no reserved range or visible VPC uses it.");
  await page.keyboard.press("Tab");
  await expect(modal.getByRole("button", { name: "Suggest another" })).toBeFocused();
  await expect(field(page, "First subnet range")).toHaveValue("10.30.1.0/24");
  await expect(field(page, "First subnet name")).toHaveValue("subnet-20260731-1950");
  await expect(modal.getByRole("switch", { name: "NAT to the internet" })).toBeChecked();
  await expect(modal.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(create(modal)).toBeEnabled();
  const bounds = await modal.boundingBox();
  expect(bounds).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  await expect(modal).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [[".create-vpc-drawer h2", "Inter"], [".create-vpc-drawer input[data-cidr]", "IBM Plex Mono"]]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await cdp.detach();
  }
  await capture(page, "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(modal).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark");

  await modal.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(modal).toHaveCount(0);
  await expect(create(page)).toBeFocused();
  await filter.fill("train");
  await create(page).press("Enter");
  await page.keyboard.press("Escape");
  await expect(create(page)).toBeFocused();
  await expect(filter).toHaveValue("train");
  await create(page).press("Enter");
  await expect(modal).toBeVisible();
  await page.reload();
  await expect(create(page)).toBeVisible();
  await expect(modal).toHaveCount(0);
  expect(await submitted(page)).toBeNull();
  expect(requests).toEqual([]);
});

test("N2 follows alternate data and permissions, fits narrow layouts and preserves rejected drafts", async ({ page }) => {
  const modal = drawer(page);
  await page.goto(`${path}?alternate&viewer`);
  await expect(page.getByRole("rowheader", { name: /gateway-network/ })).toBeVisible();
  await expect(create(page)).toHaveCount(0);
  await page.goto(`${path}?alternate&revoked`);
  await create(page).click();
  await expect(create(modal)).toBeDisabled();
  await field(page, "Name").press("Enter");
  expect(await submitted(page)).toBeNull();
  await modal.getByRole("button", { name: "Close" }).click();
  await expect(create(page)).toBeFocused();

  await page.goto(`${path}?alternate`);
  await create(page).press("Enter");
  await expect(modal).toHaveAccessibleDescription("Owned by edge-observability. You can share it into other projects later.");
  await expect(field(page, "Name")).toHaveValue("telemetry-network");
  await expect(field(page, "Range")).toHaveValue("172.23.16.0/20");
  await expect(field(page, "First subnet name")).toHaveValue("collectors");
  const nat = modal.getByRole("switch", { name: "NAT to the internet" });
  await expect(nat).not.toBeChecked();
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await modal.evaluate(element => [...element.querySelectorAll(".create-vpc-body, .create-vpc-range"),
      element, globalThis.document.documentElement].every(node => node.scrollWidth <= node.clientWidth))).toBe(true);
    await expect(modal.getByRole("button", { name: "Cancel" })).toBeInViewport();
    await expect(create(modal)).toBeInViewport();
  }
  await capture(page, "320");

  await field(page, "Name").fill("");
  await expect(field(page, "Name")).toHaveAccessibleDescription("A name will be assigned when you create this resource.");
  await field(page, "Name").fill("metrics");
  await field(page, "Range").fill("100.64.10.0/24");
  await expect(modal.getByText("Available to the edge project.")).toHaveCount(0);
  await create(modal).click();
  await expect(field(page, "Range")).toBeFocused();
  await expect(field(page, "Range")).toHaveAttribute("aria-invalid", "true");
  await expect(field(page, "Range")).toHaveAccessibleDescription("Reserved for Tailscale (100.64.0.0/10). Pick another range.");
  await expect(field(page, "Range")).toHaveValue("100.64.10.0/24");
  await expect(field(page, "Name")).toHaveValue("metrics");
  await expect(create(modal)).toBeDisabled();

  await modal.getByRole("button", { name: "Suggest another" }).press("Enter");
  await expect(field(page, "Range")).toHaveValue("172.23.32.0/20");
  await expect(field(page, "First subnet range")).toHaveValue("172.23.33.0/24");
  await expect(field(page, "Range")).not.toHaveAttribute("aria-invalid");
  await nat.press("Space");
  await create(modal).press("Enter");
  await expect(modal).toHaveCount(0);
  expect(await submitted(page)).toEqual({ name: "metrics", cidr: "172.23.32.0/20",
    first_subnet: { name: "collectors", cidr: "172.23.33.0/24" }, nat: true });
});
