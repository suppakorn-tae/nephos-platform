// Checks the C7 advanced screen: reference layout, placement, clone mode, volumes, device,
// recipes, the CUDA tick and render-only createOrb intents.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const ref = (id, name = id) => ({ id, name });
const candidates = [
  { node: ref("node-forge", "forge-1"), up: true, fits: true },
  { node: ref("node-atlas", "atlas"), up: true, fits: true },
  { node: ref("node-west", "west"), up: false, fits: false, reason: "Too little RAM" },
];
const devices = [
  { id: "dev-a100", node: ref("node-forge", "forge-1"), pci_address: "0000:41:00.0", vendor_id: "10de",
    description: "NVIDIA A100 80GB", class: "GPU", state: "assignable", node_up: true },
  { id: "dev-amd", node: ref("node-atlas", "atlas"), pci_address: "0000:03:00.0", vendor_id: "1022",
    description: "AMD EPYC", class: null, state: "assignable", node_up: true },
];
const recipes = [
  { id: "rec-docker", name: "docker", title: "Docker", versions: ["27.3", "27.2", "26.1"],
    offered_versions: ["27.3", "27.2", "26.1"] },
  { id: "rec-python", name: "python", title: "Python", versions: ["3.13", "3.12"],
    offered_versions: ["3.13", "3.12"] },
  { id: "rec-node", name: "node", title: "Node.js via nvm", versions: ["22", "20"],
    offered_versions: ["22", "20"] },
  { id: "rec-rust", name: "rust", title: "Rust", versions: ["1.90", "1.89"], offered_versions: ["1.90"] },
  { id: "rec-go", name: "go", title: "Go", versions: ["1.25", "1.24"], offered_versions: ["1.25", "1.24"] },
  { id: "rec-cuda", name: "cuda", title: "CUDA", versions: ["13.0", "12.6"],
    offered_versions: ["13.0", "12.6"], suggest_pci_vendor: "10de" },
];
const baseBody = { name: "orb-20260731-1950", image_id: "img-ubuntu", size: { size_id: "size-medium" }, root_disk_gib: 20 };
const draft = {
  placement: "automatic", nodeId: "", fullClone: false,
  volumes: [{ id: "vol-dev2", name: "dev-2-data", sizeGiB: "100" }],
  deviceId: "",
  recipes: [
    { recipeId: "rec-docker", version: "27.3", enabled: true },
    { recipeId: "rec-python", version: "3.13", enabled: true },
    { recipeId: "rec-node", version: "22", enabled: false },
    { recipeId: "rec-rust", version: "1.90", enabled: false },
    { recipeId: "rec-go", version: "1.25", enabled: false },
    { recipeId: "rec-cuda", version: "13.0", enabled: false },
  ],
};
const quotaAfter = [
  { resource: "millivcpu", used: 14000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 26624, cap: 65536, source: "project" },
  { resource: "public_ip", used: 4, cap: 5, source: "project" },
];
const reference = {
  project: ref("project-ml", "ml"), candidates, devices, recipes, draft, quotaAfter, baseBody,
  summary: {
    image: "Ubuntu 24.04", size: "n1.medium · 2 vCPU · 4 GiB", network: "default / default-a",
    publicIp: "On · home-lan", sshKeys: "laptop, desktop", consolePassword: "Not set",
  },
  canCreate: true,
};

const path = "/test-create-orb-advanced/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-orb-advanced.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c7",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C7 Create Orb</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c7Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const main = page => page.locator("main.create-orb");
const actions = page => page.evaluate(() => globalThis.c7Actions);
const createButton = page => page.getByRole("button", { name: "Create Orb", exact: true });
const cancelButton = page => page.getByRole("button", { name: "Cancel", exact: true });
const placementRadio = (page, name) => page.getByRole("radio", { name, exact: true });
const recipeBox = (page, title) => page.getByRole("checkbox", { name: title, exact: true });
const recipeVersion = (page, title) => page.getByRole("combobox", { name: `${title} version`, exact: true });
const deviceSelect = page => page.getByRole("combobox", { name: "Device", exact: true });
const volumeRows = page => page.getByRole("table").locator("tbody tr th[scope=\"row\"]");
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");
const barValue = (page, label) => page.locator(".create-orb-bar")
  .filter({ has: page.locator(".create-orb-bar-label").filter({ hasText: new RegExp(`^${label}$`) }) })
  .locator(".create-orb-bar-value");

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C7 renders the advanced screen in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);

    await expect(main(page).getByRole("heading", { name: "Create Orb", level: 1 })).toBeVisible();
    await expect(main(page).getByRole("navigation", { name: "Breadcrumb" })).toContainText("ml›Orbs›Create Orb");
    const steps = main(page).getByRole("list", { name: "Create Orb steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(main(page).locator('[aria-current="step"]')).toHaveText("4Advanced");

    const panel = main(page).getByRole("region", { name: "Advanced" });
    await expect(panel.getByText("Defaults suit most Orbs.")).toBeVisible();
    await expect(placementRadio(page, "Automatic")).toBeChecked();
    await expect(placementRadio(page, "Pick a node")).not.toBeChecked();
    await expect(page.getByText("Nephos picks the node with the most free RAM.")).toBeVisible();
    await expect(page.getByText("Only nodes with room for this size are listed.")).toBeVisible();
    await expect(placementRadio(page, "Linked clone")).toBeChecked();
    await expect(placementRadio(page, "Full clone")).not.toBeChecked();
    await expect(page.getByText("Fast. Shares the base image.")).toBeVisible();
    await expect(page.getByText("Slower. A separate copy.")).toBeVisible();

    const table = page.getByRole("table");
    await expect(table.locator("thead")).toContainText("Name");
    await expect(table.locator("thead")).toContainText("Size");
    await expect(table.locator("thead")).toContainText("Node");
    await expect(volumeRows(page)).toHaveText(["dev-2-data"]);
    await expect(page.getByRole("row", { name: /dev-2-data/ })).toContainText("100 GiB");
    await expect(page.getByRole("row", { name: /dev-2-data/ })).toContainText("same as Orb");
    await expect(page.getByRole("button", { name: "Edit dev-2-data" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove dev-2-data" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add volume" })).toBeVisible();

    await expect(deviceSelect(page)).toHaveText("None");
    await expect(page.getByText("An Orb with a device stays on that device's node.")).toBeVisible();

    await expect(recipeBox(page, "Docker")).toBeChecked();
    await expect(recipeBox(page, "Python")).toBeChecked();
    for (const title of ["Node.js via nvm", "Rust", "Go", "CUDA"]) {
      await expect(recipeBox(page, title)).not.toBeChecked();
    }
    await expect(recipeVersion(page, "Docker")).toContainText("27.3");
    await expect(recipeVersion(page, "Python")).toContainText("3.13");
    await expect(recipeVersion(page, "Node.js via nvm")).toContainText("22");
    await expect(recipeVersion(page, "Rust")).toContainText("1.90");
    await expect(recipeVersion(page, "Go")).toContainText("1.25");
    await expect(recipeVersion(page, "CUDA")).toContainText("13.0");
    await expect(page.getByText("CUDA is ticked for you when you pick an NVIDIA GPU as the device.")).toBeVisible();

    await expect(summaryValue(page, "Name")).toHaveText("orb-20260731-1950");
    await expect(summaryValue(page, "Image")).toHaveText("Ubuntu 24.04");
    await expect(summaryValue(page, "Size")).toHaveText("n1.medium · 2 vCPU · 4 GiB");
    await expect(summaryValue(page, "Root disk")).toHaveText("20 GiB · linked clone");
    await expect(summaryValue(page, "Network")).toHaveText("default / default-a");
    await expect(summaryValue(page, "Pseudo public IP")).toHaveText("On · home-lan");
    await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop");
    await expect(summaryValue(page, "Console password")).toHaveText("Not set");
    await expect(summaryValue(page, "Node")).toHaveText("Automatic");
    await expect(page.getByRole("heading", { name: "ml after this Orb" })).toBeVisible();
    await expect(barValue(page, "vCPU")).toHaveText("14 of 32");
    await expect(barValue(page, "RAM")).toHaveText("26 of 64 GiB");
    await expect(barValue(page, "Pseudo public IPs")).toHaveText("4 of 5");
    await expect(page.getByText("Usually ready in under a minute.")).toBeVisible();
    await expect(createButton(page)).toBeEnabled();
    await expect(cancelButton(page)).toBeEnabled();

    if (width === 320) {
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      for (const control of [createButton(page), cancelButton(page),
        page.getByRole("button", { name: "Add volume" }),
        main(page).getByRole("button", { name: "ml", exact: true }),
        main(page).getByRole("button", { name: "Orbs", exact: true })]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      for (const row of await main(page).locator(".orb-adv-radio").all()) {
        expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".create-orb h1" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
    }
    const evidence = process.env.C7_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C7-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C7-${capture}`, { body: screenshot, contentType: "image/png" });

    await placementRadio(page, "Automatic").focus();
    await page.keyboard.press("ArrowDown");
    await expect(placementRadio(page, "Pick a node")).toBeChecked();
    await expect(page.getByRole("combobox", { name: "Node", exact: true })).toBeVisible();
    await expect(summaryValue(page, "Node")).toHaveText("Choose a node");
    expect(requests).toEqual([]);
  });
}

test("C7 edits placement, clone mode, device, recipes and volumes as intents", async ({ page }) => {
  const requests = await mount(page, reference);

  // Every row state matches the 4-column header: Name, Size, Node, Actions.
  const headerCells = page.getByRole("table").locator("thead tr > *");
  const rowCells = page.getByRole("table").locator("tbody tr").first().locator("> *");
  await expect(headerCells).toHaveCount(4);
  await expect(rowCells).toHaveCount(4);

  await placementRadio(page, "Pick a node").click();
  await chooseOption(page.getByRole("combobox", { name: "Node", exact: true }), { label: "atlas" });
  await expect(summaryValue(page, "Node")).toHaveText("atlas");
  await expect(page.getByRole("row", { name: /dev-2-data/ })).toContainText("atlas");

  await placementRadio(page, "Full clone").click();
  await expect(summaryValue(page, "Root disk")).toHaveText("20 GiB · full clone");

  await recipeBox(page, "Rust").press("Space");
  await expect(recipeBox(page, "Rust")).toBeChecked();
  await chooseOption(recipeVersion(page, "Python"), { label: "3.12" });

  await chooseOption(deviceSelect(page), { label: "NVIDIA A100 80GB · forge-1" });
  await expect(recipeBox(page, "CUDA")).toBeChecked();

  await page.getByRole("button", { name: "Add volume" }).click();
  await expect(page.getByRole("table").locator("tbody tr")
    .filter({ has: page.getByLabel("New volume name", { exact: true }) }).locator("> *")).toHaveCount(4);
  await page.getByLabel("New volume name", { exact: true }).fill("Bad Name!");
  await expect(page.getByText("Use lowercase letters, digits and hyphens (63 characters max).")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save volume" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Save volume" }).press("Enter");
  expect(await actions(page)).toEqual([]);
  await page.getByLabel("New volume name", { exact: true }).fill("cache");
  await page.getByLabel("New volume size (GiB)", { exact: true }).fill("0");
  await expect(page.getByText("Enter at least 1 whole GiB.")).toBeVisible();
  await page.getByLabel("New volume size (GiB)", { exact: true }).fill("50");
  await page.getByRole("button", { name: "Save volume" }).click();
  await expect(volumeRows(page)).toHaveText(["cache", "dev-2-data"]);

  await page.getByRole("button", { name: "Sort volumes by name" }).click();
  await expect(volumeRows(page)).toHaveText(["dev-2-data", "cache"]);
  await page.getByRole("button", { name: "Sort volumes by name" }).click();
  await expect(volumeRows(page)).toHaveText(["cache", "dev-2-data"]);

  await page.getByRole("button", { name: "Edit dev-2-data" }).click();
  await expect(page.getByRole("table").locator("tbody tr")
    .filter({ has: page.getByLabel("Volume name", { exact: true }) }).locator("> *")).toHaveCount(4);
  await page.getByLabel("Volume size (GiB)", { exact: true }).fill("120");
  await page.getByRole("button", { name: "Save volume" }).click();
  await expect(page.getByRole("row", { name: /dev-2-data/ })).toContainText("120 GiB");

  await page.getByRole("button", { name: "Remove cache" }).click();
  await expect(volumeRows(page)).toHaveText(["dev-2-data"]);

  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([
    ["createOrb", {
      target: { project: "project-ml" },
      body: {
        ...baseBody,
        full_clone: true,
        node_id: "node-atlas",
        device_id: "dev-a100",
        recipes: [
          { recipe_id: "rec-docker", version: "27.3" },
          { recipe_id: "rec-python", version: "3.12" },
          { recipe_id: "rec-rust", version: "1.90" },
          { recipe_id: "rec-cuda", version: "13.0" },
        ],
        data_volumes: [{ name: "dev-2-data", size_gib: 120, delete_with_workload: true }],
      },
    }],
  ]);

  await cancelButton(page).click();
  await main(page).getByRole("button", { name: "Orbs", exact: true }).click();
  await main(page).getByRole("button", { name: "ml", exact: true }).click();
  expect((await actions(page)).map(([action]) => action))
    .toEqual(["createOrb", "cancel", "backToOrbs", "backToProject"]);
  expect(requests).toEqual([]);
});

test("C7 follows alternate data and withholds or delays the create action", async ({ page }) => {
  const requests = await mount(page, {
    ...reference,
    project: ref("project-ops", "ops"),
    candidates: [{ node: ref("node-west", "west"), up: false, fits: false, reason: "Too little RAM" }],
    devices: [],
    recipes: recipes.slice(0, 1),
    draft: {
      placement: "automatic", nodeId: "", fullClone: true, volumes: [],
      deviceId: "dev-gone",
      recipes: [{ recipeId: "rec-docker", version: "26.1", enabled: true }],
    },
    baseBody: { image_id: "img-debian", size: { millivcpu: 8000, ram_mib: 16384 }, root_disk_gib: 40 },
    summary: {
      image: "Debian 12", size: "8 vCPU · 16 GiB", network: "lab / lab-a",
      publicIp: "Off", sshKeys: "Generate a key", consolePassword: "Set",
    },
    quotaAfter: [{ resource: "public_ip", used: 2, cap: null, source: "project" }],
    canCreate: true,
  });
  await expect(summaryValue(page, "Name")).toHaveText("Generated on create");
  await expect(summaryValue(page, "Image")).toHaveText("Debian 12");
  await expect(summaryValue(page, "Root disk")).toHaveText("40 GiB · full clone");
  await expect(summaryValue(page, "Node")).toHaveText("Automatic");
  await expect(summaryValue(page, "Console password")).toHaveText("Set");
  await expect(page.getByText("2 · no cap")).toBeVisible();
  await expect(recipeVersion(page, "Docker")).toContainText("26.1");
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Review the unavailable device.");
  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);

  await page.unroute("**/*");
  const blocked = await mount(page, {
    ...reference,
    draft: { ...reference.draft, placement: "node" },
    canCreate: false,
  });
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Requires a project member or owner.");
  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([]);

  await page.unroute("**/*");
  const capacity = await mount(page, { ...reference, draft: { ...reference.draft, placement: "node" } });
  await page.getByRole("combobox", { name: "Node", exact: true }).press("Enter");
  await expect(page.getByRole("option", { name: "forge-1" })).toBeVisible();
  await expect(page.getByRole("option", { name: "atlas" })).toBeVisible();
  await expect(page.getByRole("option", { name: "west" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Choose a node with room for this size first.");
  await page.unroute("**/*");

  await mount(page, { ...reference, pending: true });
  const pendingCreate = page.locator(".create-orb-create");
  await expect(pendingCreate).toHaveAttribute("aria-busy", "true");
  await expect(pendingCreate).toContainText("Creating…");
  await pendingCreate.press("Enter");
  expect(await actions(page)).toEqual([]);

  await page.unroute("**/*");
  const failed = await mount(page, {
    ...reference,
    failure: ["Quota exceeded for vCPU: 33 of 32 after this Orb."],
  });
  await expect(page.getByRole("alert")).toContainText("Quota exceeded for vCPU");
  await expect(createButton(page)).toBeEnabled();
  expect(blocked).toEqual([]);
  expect(capacity).toEqual([]);
  expect(failed).toEqual([]);
});
