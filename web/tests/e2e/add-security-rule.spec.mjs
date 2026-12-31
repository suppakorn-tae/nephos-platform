// Exercises N8 through its N7 entry and captures the drawer under exported dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const path = "/test-n8/";
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/add-security-rule.tsx", import.meta.url))],
    outdir: "test-n8", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split(".").at(-1), file.text]));
  assets.styles = styles.join("");
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n8/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route("**/test-n8/fixture.css", route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N8 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

const entry = page => page.getByRole("region", { name: /bound rules/ }).getByRole("button", { name: "Add rule", exact: true });
const drawer = page => page.getByRole("dialog", { name: /Add (inbound|outbound) rule/ });
const protocol = page => drawer(page).getByRole("combobox", { name: "Protocol" });
const ports = page => drawer(page).getByRole("textbox", { name: "Ports" });
const submit = page => drawer(page).getByRole("button", { name: "Add rule", exact: true });
const intents = page => page.evaluate(() => globalThis.n8Intents);

async function open(page) {
  await entry(page).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(protocol(page)).toBeFocused();
}

test("mounts on the keyboard entry, preserves a rejected draft and returns focus", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.goto(path);
  await expect(drawer(page)).toHaveCount(0);
  await open(page);
  await expect(protocol(page)).toHaveText("TCP");
  await page.keyboard.press("Tab");
  await expect(ports(page)).toBeFocused();
  await expect(ports(page)).toHaveValue("5432");
  const source = drawer(page).getByRole("textbox", { name: "Source" });
  const description = drawer(page).getByRole("textbox", { name: "Description optional" });
  await expect(source).toHaveValue("10.20.0.0/16");
  await expect(description).toHaveValue("Postgres from train-net");
  expect(await intents(page)).toEqual([]);

  await ports(page).fill("80");
  await source.fill("0.0.0.0/0");
  await submit(page).press("Enter");
  await expect(ports(page)).toHaveAttribute("aria-invalid", "true");
  await expect(ports(page)).toHaveAccessibleDescription(/TCP 80 from 0\.0\.0\.0\/0 already exists in web/);
  await expect(ports(page)).toHaveValue("80");
  await expect(description).toHaveValue("Postgres from train-net");
  expect(await intents(page)).toEqual([{
    projectId: "project-ml", groupId: "group-web", ifMatch: '"web-rev"',
    body: { direction: "ingress", protocol: "tcp", port_from: 80, port_to: 80,
      remote_cidr: "0.0.0.0/0", description: "Postgres from train-net" },
  }]);

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await open(page);
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  await open(page);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("uses outbound scope, eligible peers and current permissions after a stale response", async ({ page }) => {
  await page.goto(`${path}?alternate`);
  await open(page);
  await expect(drawer(page)).toHaveAccessibleName("Add outbound rule");
  await expect(drawer(page)).toHaveAccessibleDescription("Applies to every Orb in field-telemetry at once.");
  await expect(ports(page)).toHaveValue("4000-4010");
  const destination = drawer(page).getByRole("combobox", { name: "Destination selection" });
  await expect(destination).toHaveText("Regional collectors");
  await chooseOption(destination, { label: "IPv4 range" });
  await expect(drawer(page).getByRole("textbox", { name: "Destination" })).toBeVisible();
  await chooseOption(destination, { label: "Regional collectors" });
  await submit(page).click();
  const intent = {
    projectId: "project-lab", groupId: "group-telemetry", ifMatch: '"telemetry-rev"',
    body: { direction: "egress", protocol: "udp", port_from: 4000, port_to: 4010,
      remote_group_id: "group-collectors", description: "Telemetry uplink" },
  };
  expect(await intents(page)).toEqual([intent]);
  await expect(submit(page)).toBeDisabled();
  await drawer(page).getByRole("button", { name: "Reload group" }).click();
  await expect(ports(page)).toHaveValue("4000-4010");
  expect(await intents(page)).toEqual([intent]);
  await chooseOption(protocol(page), "icmp");
  await expect(ports(page)).toBeDisabled();
  await submit(page).click();
  await expect(entry(page)).toBeFocused();
  expect(await intents(page)).toEqual([intent, { ...intent, ifMatch: '"telemetry-reloaded"', body: {
    direction: "egress", protocol: "icmp", remote_group_id: "group-collectors", description: "Telemetry uplink",
  } }]);

  await page.goto(`${path}?alternate&viewer`);
  await expect(page.getByRole("heading", { name: "field-telemetry" })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
});

test("matches the reference drawer geometry in both themes and stacks controls at 320px", async ({ page }, testInfo) => {
  await page.goto(path);
  await open(page);
  const panel = drawer(page);
  const bounds = await panel.boundingBox();
  expect(bounds).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  expect((await protocol(page).boundingBox()).y).toBe((await ports(page).boundingBox()).y);
  expect((await submit(page).boundingBox()).y).toBeGreaterThan(840);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, family] of [[".add-rule-drawer h2", /^Inter/], [".add-rule-drawer [data-cidr]", /^IBM Plex Mono/]]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(family), isCustomFont: true })]));
  }
  await cdp.detach();
  const capture = filename => page.screenshot({
    path: env.N8_EVIDENCE_DIR ? join(env.N8_EVIDENCE_DIR, filename) : testInfo.outputPath(filename),
  });
  const background = () => panel.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await capture("N8-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture("N8-dark.png");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 680 });
    await expect(panel).toBeVisible();
    expect(await panel.evaluate(element => element.scrollWidth)).toBe(await panel.evaluate(element => element.clientWidth));
    const body = panel.locator(".add-rule-body");
    expect(await body.evaluate(element => element.scrollWidth)).toBe(await body.evaluate(element => element.clientWidth));
    await expect(submit(page)).toBeInViewport();
  }
  expect(await panel.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 680 });
  expect((await ports(page).boundingBox()).y).toBeGreaterThan((await protocol(page).boundingBox()).y);
  await capture("N8-320.png");
});
