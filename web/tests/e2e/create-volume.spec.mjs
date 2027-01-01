// Exercises S2 with the shared dashboard shell and a test-only createVolume owner.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { fileURLToPath, URL } from "node:url";
import { readFile } from "node:fs/promises";

const path = "/test-s2/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-volume.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s2",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, { search = "", create = () => 200 } = {}) {
  const writes = [];
  const requests = [];
  await page.exposeFunction("observeCreateVolume", intent => { writes.push(intent); return create(); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.route("**/api/**", route => route.abort());
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S2 Create volume</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { writes, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Create volume" });
const nameField = page => drawer(page).getByRole("textbox", { name: "Name", exact: true });
const sizeField = page => drawer(page).getByRole("textbox", { name: "Size", exact: true });
const attachField = page => drawer(page).getByRole("combobox", { name: /Attach to/ });
const submit = page => button(drawer(page), "Create volume");
const radio = (page, name) => drawer(page).getByRole("radio", { name });

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S2 ${capture} renders the design draft and drives the createVolume intent`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    const entry = button(page, "Create volume");
    await entry.press("Enter");
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveValue("train-data-2");
    await expect(drawer(page).getByText("An empty disk. Attach it to an Orb on the same node.")).toBeVisible();
    await expect(sizeField(page)).toHaveValue("200");
    await expect(drawer(page).getByText("Volumes grow later, never shrink.")).toBeVisible();

    await expect(radio(page, /forge-1, nvme-thin/)).toBeChecked();
    await expect(radio(page, /hestia, hdd-thin/)).not.toBeChecked();
    await expect(radio(page, /atlas, nvme-thin/)).not.toBeChecked();
    await expect(radio(page, /forge-2, ssd-thin/)).toBeDisabled();
    await expect(drawer(page).getByText("780 GiB", { exact: true })).toBeVisible();
    await expect(drawer(page).getByText("2.4 TiB", { exact: true })).toBeVisible();
    await expect(drawer(page).getByText("920 GiB", { exact: true })).toBeVisible();
    await expect(drawer(page).getByText("Node down", { exact: true })).toBeVisible();

    await expect(attachField(page)).toHaveText("train-3 (forge-1)");
    await expect(drawer(page).getByText("Only Orbs on forge-1 are listed.")).toBeVisible();
    await expect(drawer(page).getByText("1,070 GiB · no cap", { exact: true })).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await expect(drawer(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await button(drawer(page), "Decrease size by 1 GiB").press("Enter");
    await expect(sizeField(page)).toHaveValue("199");
    await button(drawer(page), "Increase size by 1 GiB").press("Enter");
    await expect(sizeField(page)).toHaveValue("200");

    await nameField(page).fill(" ");
    await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(drawer(page).getByText("Enter a name with 1 to 63 characters.")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await nameField(page).fill("train-data-2");

    await radio(page, /hestia, hdd-thin/).click();
    await expect(radio(page, /hestia, hdd-thin/)).toBeChecked();
    await expect(attachField(page)).toHaveText("Do not attach");
    await expect(drawer(page).getByText("Only Orbs on hestia are listed.")).toBeVisible();
    await attachField(page).press("Enter");
    await page.getByRole("option", { name: "backup-1 (hestia)" }).press("Enter");
    await expect(attachField(page)).toHaveText("backup-1 (hestia)");

    await submit(page).press("Enter");
    await expect(drawer(page)).toHaveCount(0);
    expect(writes).toEqual([{
      projectId: "project-ml",
      idempotencyKey: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
      body: { name: "train-data-2", size_gib: 200, pool_id: "pool-hestia", attach_to_workload_id: "orb-backup-1" },
    }]);
    expect(requests).toEqual([]);

    await entry.press("Enter");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry).toBeFocused();
  });
}

test("S2 surfaces POOL_FULL and lets the owner retry with the same intent shape", async ({ page }) => {
  let calls = 0;
  const { writes, requests } = await mount(page, { create: () => ++calls === 1 ? 422 : 200 });
  await button(page, "Create volume").press("Enter");
  await submit(page).press("Enter");
  const alert = drawer(page).getByRole("alert");
  await expect(alert).toContainText("POOL_FULL");
  await expect(alert).toContainText("pool-full-422");
  await expect(submit(page)).toBeEnabled();
  await button(drawer(page), "Increase size by 1 GiB").press("Enter");
  await expect(sizeField(page)).toHaveValue("201");
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[0].body.size_gib).toBe(200);
  expect(writes[1].body.size_gib).toBe(201);
  expect(writes[0].idempotencyKey).toEqual(writes[1].idempotencyKey);
  expect(requests).toEqual([]);
});

test("S2 warns when the projected use crosses the project disk cap", async ({ page }) => {
  await mount(page, { search: "?over-cap" });
  await button(page, "Create volume").press("Enter");
  await expect(drawer(page).getByRole("status")).toContainText("disk cap of 1,024 GiB");
  await expect(drawer(page).getByText("1,070 GiB · 1,024 GiB cap", { exact: true })).toBeVisible();
  await expect(submit(page)).toBeEnabled();
});

test("S2 keeps the Create action closed for viewers", async ({ page }) => {
  const { requests } = await mount(page, { search: "?viewer" });
  const entry = button(page, "Create volume");
  await expect(entry).toBeDisabled();
  await entry.click({ force: true });
  await expect(drawer(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});
