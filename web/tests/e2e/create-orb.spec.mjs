// Checks the C5 create screen: reference layouts, live draft edits, validation, permissions and the createOrb intent.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const ref = (id, name = id) => ({ id, name });
const image = (id, family, version, name) => ({
  id, enabled: true, name, family, version, location: "nas", size_bytes: 687194767,
  state: "ready", uploaded_at: "2026-11-02T09:00:00Z",
});
const size = (id, millivcpu, ram_mib) => ({
  id, series: "n1", name: id, full_name: `n1.${id}`, millivcpu, ram_mib,
});
const images = [
  image("img-ubuntu-2404", "Ubuntu", "24.04 LTS", "ubuntu-24.04"),
  image("img-ubuntu-2204", "Ubuntu", "22.04 LTS", "ubuntu-22.04"),
  image("img-debian-12", "Debian", "12", "debian-12"),
  image("img-rocky-9", "Rocky Linux", "9.4", "rocky-9.4"),
  image("img-alpine-320", "Alpine", "3.20", "alpine-3.20"),
  image("img-fedora-40", "Fedora", "40", "fedora-40"),
];
const sizes = [size("small", 1000, 1024), size("medium", 2000, 4096), size("large", 4000, 8192)];
const fitsOn = [
  { sizeId: "small", nodes: [ref("forge-1"), ref("atlas"), ref("west")] },
  { sizeId: "medium", nodes: [ref("forge-1"), ref("atlas")] },
  { sizeId: "large", nodes: [ref("forge-1"), ref("atlas")] },
];
const defaults = {
  network: "default / default-a", publicIp: "On · home-lan", sshKeys: "laptop, desktop",
  sshPassword: "Not set", node: "Automatic",
};
const quotaBase = [
  { resource: "millivcpu", used: 12000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 22528, cap: 65536, source: "project" },
  { resource: "public_ip", used: 3, cap: 5, source: "project" },
];
const draft = {
  name: "orb-20260731-1950", imageId: "img-ubuntu-2404", sizeId: "medium",
  customVcpu: "", customRamGiB: "", rootDiskGiB: "20",
};
const reference = {
  project: ref("project-ml", "ml"), images, sizes, fitsOn, defaults, draft, quotaBase, canCreate: true,
};
const alternate = {
  ...reference,
  project: ref("project-ops", "ops"),
  defaults: { ...defaults, sshKeys: undefined, sshPassword: "Set" },
  draft: {
    name: "", imageId: "img-debian-12", sizeId: "custom", customVcpu: "8", customRamGiB: "16",
    rootDiskGiB: "40",
  },
  quotaBase: [
    { resource: "millivcpu", used: 20000, cap: 40000, source: "project" },
    { resource: "ram_mib", used: 30720, cap: 65536, source: "project" },
    { resource: "public_ip", used: 1, cap: 5, source: "project" },
  ],
};

const path = "/test-create-orb/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-orb.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c5",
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
      <title>C5 Create Orb</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c5Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const main = page => page.locator("main.create-orb");
const actions = page => page.evaluate(() => globalThis.c5Actions);
const nameInput = page => page.getByLabel("Name", { exact: true });
const versionSelect = page => page.getByRole("combobox", { name: "Version", exact: true });
const createButton = page => page.getByRole("button", { name: "Create Orb", exact: true });
const cancelButton = page => page.getByRole("button", { name: "Cancel", exact: true });
const imageRadio = (page, family) => page.getByRole("radio", { name: family, exact: true });
const sizeRadio = (page, name) => page.getByRole("radio", { name: new RegExp(`^${name}, `) });
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");
const barValue = (page, label) => page.locator(".create-orb-bar")
  .filter({ has: page.locator(".create-orb-bar-label").filter({ hasText: new RegExp(`^${label}$`) }) })
  .locator(".create-orb-bar-value");

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`${capture === "dark" ? "D8" : "C5"} renders the create screen in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);

    await expect(main(page).getByRole("heading", { name: "Create Orb", level: 1 })).toBeVisible();
    await expect(main(page).getByRole("navigation", { name: "Breadcrumb" })).toContainText("ml›Orbs›Create Orb");
    await expect(page.getByText("Most fields have defaults. Change what you need, then create.")).toBeVisible();
    const steps = main(page).getByRole("list", { name: "Create Orb steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(steps).toHaveText([/^1Name and image$/, /^2Size$/, /^3Network and access$/, /^4Advanced$/]);
    await expect(main(page).locator('[aria-current="step"]')).toHaveCount(2);

    await expect(nameInput(page)).toHaveValue("orb-20260731-1950");
    await expect(page.getByText("Sets the initial hostname. Renaming later keeps it unchanged.")).toBeVisible();
    await expect(main(page).getByRole("radio")).toHaveCount(9);
    await expect(imageRadio(page, "Ubuntu")).toBeChecked();
    for (const family of ["Debian", "Rocky Linux", "Alpine", "Fedora"]) {
      await expect(imageRadio(page, family)).not.toBeChecked();
    }
    await expect(versionSelect(page)).toContainText("24.04 LTS");
    await expect(sizeRadio(page, "n1.medium")).toBeChecked();
    await expect(main(page).getByText("Whole vCPUs only · 1 to 256")).toBeVisible();
    await expect(sizeRadio(page, "n1.small")).toHaveAttribute("aria-label", /1 vCPU, 1 GiB, fits on 3 nodes/);
    await expect(sizeRadio(page, "n1.large")).toHaveAttribute("aria-label", /4 vCPU, 8 GiB, fits on forge-1, atlas/);
    await expect(sizeRadio(page, "Custom")).toHaveAttribute("aria-label", /1 to 256 vCPU, 1 to 64 GiB, depends on placement/);

    await expect(page.getByLabel("Root disk", { exact: true })).toHaveValue("20");
    await expect(page.getByText("Disks can grow later, never shrink.")).toBeVisible();

    await expect(summaryValue(page, "Name")).toHaveText("orb-20260731-1950");
    await expect(summaryValue(page, "Image")).toHaveText("Ubuntu 24.04 LTS");
    await expect(summaryValue(page, "Size")).toHaveText("n1.medium · 2 vCPU · 4 GiB");
    await expect(summaryValue(page, "Root disk")).toHaveText("20 GiB · linked clone");
    await expect(summaryValue(page, "Network")).toHaveText("default / default-a");
    await expect(summaryValue(page, "Pseudo public IP")).toHaveText("On · home-lan");
    await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop");
    await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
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
      const controls = [createButton(page), cancelButton(page),
        page.getByRole("button", { name: "Decrease root disk" }),
        page.getByRole("button", { name: "Increase root disk" }),
        main(page).getByRole("button", { name: "ml", exact: true }),
        main(page).getByRole("button", { name: "Orbs", exact: true })];
      for (const control of controls) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      for (const card of await main(page).locator(".create-orb-image").all()) {
        expect((await card.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      for (const row of await main(page).locator(".create-orb-size").all()) {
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
    const evidence = process.env.C5_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C5-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C5-${capture}`, { body: screenshot, contentType: "image/png" });

    await nameInput(page).focus();
    await page.keyboard.press("Tab");
    await expect(imageRadio(page, "Ubuntu")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(imageRadio(page, "Debian")).toBeChecked();
    await expect(summaryValue(page, "Image")).toHaveText("Debian 12");
    expect(requests).toEqual([]);
  });
}

test("C5 updates the summary, quota bars and steppers as the draft changes", async ({ page }) => {
  const requests = await mount(page, reference);

  await nameInput(page).fill("edge-cache-2");
  await expect(summaryValue(page, "Name")).toHaveText("edge-cache-2");

  await main(page).locator('.create-orb-image[data-family="Alpine"]').click();
  await expect(versionSelect(page)).toContainText("3.20");
  await expect(summaryValue(page, "Image")).toHaveText("Alpine 3.20");
  await main(page).locator('.create-orb-image[data-family="Ubuntu"]').click();
  await chooseOption(versionSelect(page), { label: "22.04 LTS" });
  await expect(summaryValue(page, "Image")).toHaveText("Ubuntu 22.04 LTS");

  await sizeRadio(page, "n1.large").click();
  await expect(summaryValue(page, "Size")).toHaveText("n1.large · 4 vCPU · 8 GiB");
  await expect(barValue(page, "vCPU")).toHaveText("16 of 32");
  await expect(barValue(page, "RAM")).toHaveText("30 of 64 GiB");

  const disk = page.getByLabel("Root disk", { exact: true });
  await page.getByRole("button", { name: "Increase root disk" }).click();
  await expect(disk).toHaveValue("21");
  await expect(summaryValue(page, "Root disk")).toHaveText("21 GiB · linked clone");
  await page.getByRole("button", { name: "Decrease root disk" }).click();
  await page.getByRole("button", { name: "Decrease root disk" }).click();
  await expect(disk).toHaveValue("19");

  await sizeRadio(page, "Custom").click();
  await expect(page.getByLabel("vCPU · whole numbers", { exact: true })).toBeVisible();
  await expect(page.getByLabel("RAM", { exact: true })).toBeVisible();
  await expect(summaryValue(page, "Size")).toHaveText("Choose custom amounts");
  await page.getByLabel("vCPU · whole numbers", { exact: true }).fill("8");
  await page.getByLabel("RAM", { exact: true }).fill("16");
  await expect(summaryValue(page, "Size")).toHaveText("8 vCPU · 16 GiB");
  await expect(barValue(page, "vCPU")).toHaveText("20 of 32");
  await expect(barValue(page, "RAM")).toHaveText("38 of 64 GiB");
  await expect(createButton(page)).toBeEnabled();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C5 validates the name, root disk and custom sizes before creating", async ({ page }) => {
  const requests = await mount(page, reference);

  await nameInput(page).fill("Bad Name!");
  await expect(page.getByText(/Start with a lowercase letter/)).toBeVisible();
  await expect(nameInput(page)).toHaveAttribute("aria-invalid", "true");
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Fix the name field first.");
  await nameInput(page).press("Enter");
  expect(await actions(page)).toEqual([]);

  await nameInput(page).fill("");
  await expect(summaryValue(page, "Name")).toHaveText("Generated on create");
  await expect(createButton(page)).toBeEnabled();

  await page.getByLabel("Root disk", { exact: true }).fill("0");
  await expect(page.getByText("Enter at least 1 whole GiB.")).toBeVisible();
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await page.getByLabel("Root disk", { exact: true }).fill("20");

  await sizeRadio(page, "Custom").click();
  await page.getByLabel("vCPU · whole numbers", { exact: true }).fill("0");
  await expect(page.getByText("Enter 1–256 whole vCPUs.")).toBeVisible();
  await page.getByLabel("vCPU · whole numbers", { exact: true }).fill("257");
  await expect(page.getByText("Enter 1–256 whole vCPUs.")).toBeVisible();
  await page.getByLabel("vCPU · whole numbers", { exact: true }).fill("4");
  await page.getByLabel("RAM", { exact: true }).fill("65");
  await expect(page.getByText("Enter 1–64 whole GiB.")).toBeVisible();
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await page.getByLabel("RAM", { exact: true }).fill("8");
  await expect(createButton(page)).toBeEnabled();
  expect(requests).toEqual([]);
});

test("C5 emits the createOrb body and the cancel and breadcrumb intents", async ({ page }) => {
  const requests = await mount(page, reference);

  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([
    ["createOrb", {
      target: { project: "project-ml" },
      body: { name: "orb-20260731-1950", image_id: "img-ubuntu-2404", size: { size_id: "medium" }, root_disk_gib: 20 },
    }],
  ]);

  await cancelButton(page).click();
  await main(page).getByRole("button", { name: "Orbs", exact: true }).click();
  await main(page).getByRole("button", { name: "ml", exact: true }).click();
  expect((await actions(page)).map(([action]) => action))
    .toEqual(["createOrb", "cancel", "backToOrbs", "backToProject"]);
  expect((await actions(page)).slice(1)).toEqual([
    ["cancel", { project: "project-ml" }],
    ["backToOrbs", "project-ml"],
    ["backToProject", "project-ml"],
  ]);
  expect(requests).toEqual([]);
});

test("C5 follows alternate data and withholds or delays the create action", async ({ page }) => {
  const requests = await mount(page, alternate);
  await expect(summaryValue(page, "Name")).toHaveText("Generated on create");
  await expect(summaryValue(page, "Image")).toHaveText("Debian 12");
  await expect(summaryValue(page, "Size")).toHaveText("8 vCPU · 16 GiB");
  await expect(summaryValue(page, "Root disk")).toHaveText("40 GiB · linked clone");
  await expect(barValue(page, "vCPU")).toHaveText("28 of 40");
  await expect(barValue(page, "RAM")).toHaveText("46 of 64 GiB");
  await expect(barValue(page, "Pseudo public IPs")).toHaveText("2 of 5");
  await expect(imageRadio(page, "Debian")).toBeChecked();
  await expect(page.getByLabel("vCPU · whole numbers", { exact: true })).toHaveValue("8");
  expect(requests).toEqual([]);

  await page.unroute("**/*");
  const denied = await mount(page, { ...alternate, canCreate: false });
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Requires a project member or owner.");
  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([]);

  await page.unroute("**/*");
  await mount(page, { ...alternate, pending: true });
  const pendingCreate = page.locator(".create-orb-create");
  await expect(pendingCreate).toHaveAttribute("aria-busy", "true");
  await expect(pendingCreate).toContainText("Creating…");
  await pendingCreate.press("Enter");
  expect(await actions(page)).toEqual([]);

  await page.unroute("**/*");
  const failed = await mount(page, {
    ...alternate,
    failure: ["Quota exceeded for vCPU: 33 of 32 after this Orb."],
  });
  await expect(page.getByRole("alert")).toContainText("Quota exceeded for vCPU");
  await expect(summaryValue(page, "SSH password")).toHaveText("Set");
  await expect(summaryValue(page, "SSH keys")).toHaveCount(0);
  await expect(createButton(page)).toBeEnabled();
  expect(denied).toEqual([]);
  expect(failed).toEqual([]);
});
