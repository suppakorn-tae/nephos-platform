// Exercises O17 with the shared dashboard shell and a test-only save owner.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { fileURLToPath, URL } from "node:url";
import { readFile } from "node:fs/promises";

const path = "/test-o17/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/save-to-dashboard.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o17",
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
  await page.exposeFunction("observeSaveToDashboard", intent => { writes.push(intent); return create(); });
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
      <title>O17 Save to dashboard</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { writes, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Save to dashboard" });
const chartField = page => drawer(page).getByRole("textbox", { name: "Chart name", exact: true });
const destinationField = page => drawer(page).getByRole("combobox", { name: "Destination", exact: true });
const dashboardField = page => drawer(page).getByRole("textbox", { name: "Dashboard name", exact: true });
const submit = page => button(drawer(page), "Save chart");
const entry = page => button(page, "Save to dashboard");

async function chooseDestination(page, name) {
  await destinationField(page).press("Enter");
  await page.getByRole("option", { name }).press("Enter");
}

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`O17 ${capture} renders the design draft and drives the createDashboard intent`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    await entry(page).press("Enter");
    await expect(chartField(page)).toBeFocused();
    await expect(drawer(page).getByText("Project ml / Save chart")).toBeVisible();
    await expect(chartField(page)).toHaveValue("Orb CPU utilization");
    await expect(destinationField(page)).toHaveText("New dashboard");
    await expect(dashboardField(page)).toHaveValue("Training overview");
    await expect(drawer(page).getByText("The chart saves the metric query and grouping so the dashboard can fetch current values.")).toBeVisible();
    await expect(drawer(page).getByText("Project", { exact: true })).toBeVisible();
    await expect(drawer(page).getByText("ml", { exact: true })).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await expect(drawer(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await chartField(page).fill(" ");
    await expect(chartField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(drawer(page).getByText("Enter a chart name with 1 to 100 characters.")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await chartField(page).fill("Orb CPU utilization");

    await dashboardField(page).fill("");
    await expect(dashboardField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(drawer(page).getByText("Enter a dashboard name with 1 to 100 characters.")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await dashboardField(page).fill("Training overview");

    await chooseDestination(page, "Capacity");
    await expect(dashboardField(page)).toHaveCount(0);
    await expect(drawer(page).getByText("The chart is added to Capacity.")).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await chooseDestination(page, "New dashboard");
    await expect(dashboardField(page)).toHaveValue("Training overview");

    await submit(page).press("Enter");
    await expect(drawer(page)).toHaveCount(0);
    expect(writes).toEqual([{
      projectId: "project-ml",
      idempotencyKey: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
      chart: {
        title: "Orb CPU utilization",
        query: {
          metric: "orb.cpu.utilization",
          group_by: ["resource"],
          aggregation: "mean",
          alignment_period_s: 300,
          aligner: "mean",
          start: "2026-12-11T11:51:00Z",
          end: "2026-12-18T11:51:00Z",
        },
        range: "7d",
      },
      create: { name: "Training overview" },
    }]);
    expect(requests).toEqual([]);

    await entry(page).press("Enter");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  });
}

test("O17 appends to an existing dashboard with the same chart shape", async ({ page }) => {
  const { writes, requests } = await mount(page);
  await entry(page).press("Enter");
  await chooseDestination(page, "Incident review");
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].appendTo).toBe("dashboard-incident-review");
  expect(writes[0].create).toBeUndefined();
  expect(writes[0].chart.title).toBe("Orb CPU utilization");
  expect(writes[0].chart.query.metric).toBe("orb.cpu.utilization");
  expect(writes[0].chart.range).toBe("7d");
  expect(writes[0].idempotencyKey).toMatch(/^[0-9a-f]{8}-/);
  expect(requests).toEqual([]);
});

test("O17 surfaces CONFLICT and lets the owner retry with the same intent shape", async ({ page }) => {
  let calls = 0;
  const { writes, requests } = await mount(page, { create: () => ++calls === 1 ? 422 : 200 });
  await entry(page).press("Enter");
  await submit(page).press("Enter");
  const alert = drawer(page).getByRole("alert");
  await expect(alert).toContainText("CONFLICT");
  await expect(alert).toContainText("conflict-409");
  await expect(submit(page)).toBeEnabled();
  await dashboardField(page).fill("Training overview v2");
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[0].create.name).toBe("Training overview");
  expect(writes[1].create.name).toBe("Training overview v2");
  expect(writes[0].idempotencyKey).toEqual(writes[1].idempotencyKey);
  expect(requests).toEqual([]);
});

test("O17 keeps Save chart closed for viewers while listDashboards data renders", async ({ page }) => {
  const { writes, requests } = await mount(page, { search: "?viewer" });
  await entry(page).press("Enter");
  await expect(chartField(page)).toHaveValue("Orb CPU utilization");
  await expect(destinationField(page)).toHaveText("New dashboard");
  await expect(drawer(page).getByText("You need permission to save charts to a dashboard.")).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await submit(page).click({ force: true });
  await expect(drawer(page)).toHaveCount(1);
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});
