// Flow 10 enters C4 via the Status trigger. The fixture owns the filtered response.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const ref = (name, id = name) => ({ id, name });
const forge = ref("forge-1");
const second = ref("forge-2");
const hestia = ref("hestia");
const orb = (name, state, home_node, day, image, millivcpu, ram_mib, size, private_ip, address) => ({
  id: name, name, state, home_node, created_at: `${day}T12:00:00Z`, image: ref(image), millivcpu, ram_mib,
  size: size ? ref(size) : null, interface: { private_ip, public_ip: address ? { address } : null },
});
const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const reference = {
  projectName: "ml", request: { project, page_size: 25 }, member: true, nodesDown: 1, initials: "TK",
  nodeSummary: { items: [forge, second, hestia], total_size: 3 },
  items: [
    orb("dev-1", "running", forge, "2026-12-02", "Ubuntu 24.04", 2000, 4096, "n1.medium", "10.0.1.21", "10.10.40.121"),
    orb("train-3", "running", forge, "2026-11-28", "Ubuntu 24.04", 4000, 8192, "n1.large", "10.0.1.30", "10.10.40.130"),
    orb("db-1", "unknown", second, "2026-11-20", "Debian 13", 2000, 4096, "n1.medium", "10.0.1.12"),
    orb("web-1", "running", hestia, "2026-11-18", "Rocky Linux 10", 1000, 1024, "n1.small", "10.0.1.13", "10.10.40.113"),
    orb("scratch-2", "stopped", hestia, "2026-11-14", "Alpine 3.22", 1000, 1024, "n1.small", "10.0.1.40"),
  ],
  allowedByOrb: {
    "dev-1": ["console", "stopOrb", "restartOrb"], "train-3": ["console", "stopOrb", "restartOrb"],
    "db-1": ["details"], "web-1": ["console", "stopOrb", "restartOrb"],
  },
};

const path = "/test-orb-status-filter/";
const evidenceDir = "/tmp/U25-C4-evidence";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-status-filter.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c4-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route(`**${path}`, route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C4 Orb status filter</title>
    ${styles}<link rel="stylesheet" href="${path}orb-status-filter.css">
    <div id="fixture"></div><script>globalThis.c4Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}orb-status-filter.js"></script>` }));
  await page.route(`**${path}orb-status-filter.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  return {
    requests,
    results: page.getByRole("region", { name: "Orb results" }),
    trigger: page.getByRole("button", { name: /^Filter by status/ }),
    menu: page.getByRole("menu", { name: "Status" }),
  };
}

const intents = page => page.evaluate(() => globalThis.c4Intents);
const option = (menu, name) => menu.getByRole("menuitemcheckbox", { name, exact: true });
const apply = menu => menu.getByRole("menuitem", { name: "Apply", exact: true });

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C4 ${name} applies draft statuses and restores focus on exit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { requests, results, trigger, menu } = await mount(page, reference);
    await expect(results.getByRole("searchbox", { name: "Filter by name, IP or label" })).toBeVisible();
    await expect(results.getByRole("combobox", { name: "Filter by node" })).toBeVisible();
    await expect(results.getByRole("button", { name: "Create Orb" })).toBeEnabled();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(option(menu, "Running")).toBeFocused();
    await page.keyboard.press("Space");
    await option(menu, "Unknown").press("Space");
    await expect(option(menu, "Running")).toHaveAttribute("aria-checked", "true");
    await expect(results.getByRole("row")).toHaveCount(6);
    expect(await intents(page)).toEqual([["status-menu", true]]);
    await apply(menu).press("Enter");
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText("Status: Running, Unknown");
    await expect(results.getByRole("row")).toHaveCount(5);
    await expect(results.getByRole("button", { name: "db-1", exact: true })).toBeVisible();
    await expect(results.getByText("1–4 of 4")).toBeVisible();
    await expect(results.getByRole("button", { name: "Clear filters" })).toBeVisible();
    expect(await intents(page)).toContainEqual(["listOrbs", { ...reference.request, state: ["running", "unknown"] }]);
    await trigger.press("Enter");
    await expect(option(menu, "Unknown")).toHaveAttribute("aria-checked", "true");
    await expect(option(menu, "Stopped")).toHaveAttribute("aria-checked", "false");

    // The desktop board anchors the menu to the applied chip, on the filter row below the list actions.
    const chipBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      expect(Math.abs(menuBox.x - chipBox.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(menuBox.y - (chipBox.y + chipBox.height))).toBeLessThanOrEqual(8);
      expect(Math.abs(chipBox.x - 527)).toBeLessThanOrEqual(8);
      expect(Math.abs(menuBox.width - 240)).toBeLessThanOrEqual(2);
    }
    await expect(results).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await page.evaluate(() => globalThis.document.fonts.ready);
    await mkdir(evidenceDir, { recursive: true });
    await page.screenshot({ fullPage: true, path: join(evidenceDir, `U25-C4-${name}.png`) });

    await option(menu, "Stopped").press("Space");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(menu).toBeHidden();
    await expect(results.getByRole("row")).toHaveCount(5);
    await trigger.press("Enter");
    await expect(option(menu, "Stopped")).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");
    await results.getByRole("button", { name: "Remove status filter" }).press("Enter");
    await expect(trigger).toBeFocused();
    await expect(results.getByRole("row")).toHaveCount(6);
    await expect(results.getByRole("button", { name: "Clear filters" })).toBeHidden();
    await page.reload();
    await expect(trigger).toHaveText("Status");
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C4 follows a viewer's data and clears a no-match filter in the same project", async ({ page }) => {
  const node = ref("Render lab", "node-render");
  const request = { project: "studio", page_size: 50, page_token: "previous", order_by: "created_at asc", q: "batch" };
  const { requests, results, trigger, menu } = await mount(page, {
    projectName: "Studio", request, member: false, initials: "SL", nodesDown: 0,
    nodeSummary: { items: [node], total_size: 1 },
    items: [orb("batch-9", "stopped", node, "2025-09-06", "Example Linux", 3000, 3584, null, "192.0.2.9")],
  });
  const create = results.getByRole("button", { name: "Create Orb" });
  await expect(create).toBeDisabled();
  await expect(results.getByRole("button", { name: "Actions", exact: true })).toBeDisabled();
  await expect(results.getByRole("checkbox")).toHaveCount(0);
  await expect(results.getByText("192.0.2.9")).toBeVisible();
  await chooseOption(results.getByRole("combobox", { name: "Filter by node" }), node.id);
  await expect(results.getByRole("combobox", { name: "Filter by node" })).toContainText("Render lab");

  await trigger.press("Enter");
  await option(menu, "Failed").press("Space");
  await apply(menu).press("Enter");
  await expect(results.getByText("No Orbs match these filters")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orbs (0)" })).toBeVisible();
  const { project, page_size, order_by, q } = request;
  expect(await intents(page)).toContainEqual(["listOrbs", { project, page_size, order_by, q, node: node.id, state: ["failed"] }]);
  await results.getByRole("button", { name: "Clear filters" }).press("Enter");
  await expect(trigger).toBeFocused();
  await expect(results.getByRole("button", { name: "batch-9" })).toBeVisible();
  expect((await intents(page)).at(-1)).toEqual(["listOrbs", { project, page_size, order_by }]);
  expect(requests).toEqual([]);
});
