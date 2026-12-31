// Verifies C26's scoped callbacks, keyboard behavior and layout with production styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c26/";
const size = (name, vcpu, ram) => ({
  id: `size-${name}`, series: "n1", name, full_name: `n1.${name}`, millivcpu: vcpu * 1000, ram_mib: ram * 1024,
});
const reference = {
  project: "project-ml", projectName: "ml", orb: { id: "orb-dev", name: "dev-1" },
  current: { millivcpu: 2000, ram_mib: 4096 },
  boot: { name: "n1.medium", millivcpu: 2000, ram_mib: 4096 },
  liveLimit: { millivcpu: 4000, ram_mib: 8192 },
  sizes: [size("small", 1, 1), size("medium", 2, 4), size("large", 4, 8)],
  power: "running", rootDiskGiB: 20, canEnter: true, canResize: true, ifMatch: '"orb-1"',
  details: {
    Image: "Ubuntu 24.04", Size: "n1.medium · 2 vCPU · 4 GiB", Node: "forge-1",
    "Private IP": "192.0.2.21", "Pseudo public IP": "198.51.100.21", "VPC / subnet": "default / default-a",
    "Security groups": "default · ssh", "Root disk": "20 GiB · linked clone", "Data volumes": "dev-1-data · 100 GiB",
    Recipes: "Docker, Python", Created: "2 Dec 2026 by Tae", Labels: "team: ml · env: dev",
  },
  command: "ssh ubuntu@198.51.100.21",
};
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-resize.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c26",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.url());
    }
  });
  await page.route("**/test-c26/orb-resize.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C26 Resize</title>${styles}
      <link rel="stylesheet" href="${path}orb-resize.css"></head><body><div id="fixture"></div>
      <script>globalThis.c26Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}orb-resize.js"></script></body></html>`,
  }));
  await page.goto(path);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.c26Actions);
const more = page => page.getByRole("button", { name: /^More actions/ });
const drawer = page => page.getByRole("dialog", { name: /^Resize / });
const radio = (page, name) => drawer(page).getByRole("radio", { name });
const submit = page => drawer(page).getByRole("button", { name: "Resize now" });
const resizeEntry = page => page.getByRole("menuitem", { name: "Resize", exact: true });

async function open(page) {
  await more(page).press("Enter");
  await expect(resizeEntry(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C26 ${capture} opens from More, tracks keyboard selection and exits without a write`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(drawer(page)).toHaveCount(0);
    await open(page);
    await expect(drawer(page)).toHaveAccessibleName("Resize dev-1");
    await expect(drawer(page)).toHaveAccessibleDescription(/n1.medium · 2 vCPU · 4 GiB at boot/);
    await expect(radio(page, /n1.medium.*Current/)).toBeFocused();
    await expect(submit(page)).toBeDisabled();
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, /n1.large.*Live/)).toBeFocused();
    await expect(radio(page, /n1.large/)).toBeChecked();
    await expect(radio(page, /n1.small.*Stop first/)).toBeVisible();
    await expect(radio(page, "Custom size")).toBeVisible();
    await expect(drawer(page).getByRole("textbox", { name: "Root disk" })).toHaveValue("20 GiB");
    await expect(drawer(page).getByText("Disks only grow.")).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await expect(drawer(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    expect(await drawer(page).boundingBox()).toMatchObject({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852,
    });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 320) {
      for (const control of [radio(page, /n1.large/).locator(".."), submit(page)]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
    const focus = drawer(page).getByRole("button", { name: "Close", exact: true });
    await page.keyboard.press("Shift+Tab");
    await expect(focus).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(submit(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(focus).toBeFocused();

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-resize-header h2", "Inter Variable"], [".c26-fixture code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const filename = `U29-C26-${capture}.png`;
    await page.screenshot({ path: env.C26_EVIDENCE ? join(env.C26_EVIDENCE, filename) : testInfo.outputPath(filename) });

    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await open(page);
    await drawer(page).getByRole("button", { name: "Cancel" }).click();
    await expect(more(page)).toBeFocused();
    expect(await actions(page)).toEqual([
      ["open", { project: reference.project, orb: reference.orb.id }],
      ["cancel", { project: reference.project, orb: reference.orb.id }],
      ["open", { project: reference.project, orb: reference.orb.id }],
      ["cancel", { project: reference.project, orb: reference.orb.id }],
    ]);
    await open(page);
    await page.reload();
    await expect(more(page)).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

const alternate = {
  ...reference,
  project: "project-ops", projectName: "Operations", orb: { id: "orb-archive", name: "archive" },
  current: { millivcpu: 3000, ram_mib: 6144 },
  boot: { name: "n1.batch", millivcpu: 3000, ram_mib: 6144 },
  liveLimit: { millivcpu: 6000, ram_mib: 10240 },
  sizes: [size("batch", 3, 6), size("fractional", 3.5, 8), size("scale", 5, 9), size("wide", 6, 12)],
  rootDiskGiB: 64, ifMatch: '"orb-2"',
};

test("C26 delegates catalog and custom sizes and preserves the rejected draft", async ({ page }) => {
  const requests = await mount(page, { ...alternate, reject: "The node has insufficient free RAM." });
  await open(page);
  await expect(drawer(page)).toHaveAccessibleName("Resize archive");
  await expect(drawer(page).getByRole("textbox", { name: "Root disk" })).toHaveValue("64 GiB");
  await expect(radio(page, /fractional/)).toHaveCount(0);
  await radio(page, /n1.scale.*9 GiB.*Live/).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("insufficient free RAM");
  await expect(radio(page, /n1.scale/)).toBeChecked();

  await radio(page, "Custom size").click();
  const cpu = drawer(page).getByRole("textbox", { name: "vCPU" });
  const ram = drawer(page).getByRole("textbox", { name: "RAM (MiB)" });
  await cpu.fill("4.5");
  await expect(submit(page)).toBeDisabled();
  await cpu.fill("4");
  await ram.fill("11000");
  await drawer(page).getByRole("button", { name: "Review restart" }).click();
  await expect(drawer(page)).toHaveCount(0);
  const target = { project: alternate.project, orb: alternate.orb.id };
  expect(await actions(page)).toEqual([
    ["open", target],
    ["resizeOrb", { target, ifMatch: alternate.ifMatch, body: { size: { size_id: "size-scale" } } }, "live"],
    ["resizeOrb", { target, ifMatch: alternate.ifMatch, body: { size: { millivcpu: 4000, ram_mib: 11000 } } }, "restart"],
  ]);
  expect(requests).toEqual([]);
});

test("C26 sends shrinking a running Orb to stop review", async ({ page }) => {
  const requests = await mount(page, reference);
  await open(page);
  await drawer(page).getByText("n1.small", { exact: true }).click();
  await expect(radio(page, /n1.small/)).toBeChecked();
  await drawer(page).getByRole("button", { name: "Review stop" }).click();
  await expect(drawer(page)).toHaveCount(0);
  const target = { project: reference.project, orb: reference.orb.id };
  expect(await actions(page)).toEqual([
    ["open", target],
    ["resizeOrb", { target, ifMatch: reference.ifMatch, body: { size: { size_id: "size-small" } } }, "stop_required"],
  ]);
  expect(requests).toEqual([]);
});

test("C26 gates entry and submission using the owning flow's permissions", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canEnter: false, canResize: false });
  await more(page).click();
  await expect(resizeEntry(page)).toBeDisabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C26 keeps review dismissible when permission to submit is unavailable", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canResize: false });
  await open(page);
  await expect(radio(page, /n1.batch/)).toBeDisabled();
  await expect(submit(page)).toBeDisabled();
  const close = drawer(page).getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await close.press("Enter");
  await expect(more(page)).toBeFocused();
  expect((await actions(page)).map(([action]) => action)).toEqual(["open", "cancel"]);
  expect(requests).toEqual([]);
});
