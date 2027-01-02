// Exercises O18 with the shared dashboard shell and a test-only update owner.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { fileURLToPath, URL } from "node:url";
import { readFile } from "node:fs/promises";

const path = "/test-o18/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/edit-dashboard.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o18",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, { search = "", update = () => 200 } = {}) {
  const writes = [];
  const requests = [];
  await page.exposeFunction("observeUpdateDashboard", intent => { writes.push(intent); return update(writes.length); });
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
      <title>O18 Edit dashboard</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { writes, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Edit dashboard" });
const nameField = page => drawer(page).getByRole("textbox", { name: "Dashboard name", exact: true });
const chartField = (page, index) => drawer(page).getByRole("combobox", { name: `Chart ${index}`, exact: true });
const rangeField = page => drawer(page).getByRole("combobox", { name: "Time range", exact: true });
const submit = page => button(drawer(page), "Save dashboard");
const entry = page => button(page, "Edit Training overview");

async function chooseChart(page, index, name) {
  await chartField(page, index).press("Enter");
  await page.getByRole("option", { name }).press("Enter");
}

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`O18 ${capture} renders the design draft and drives the updateDashboard intent`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    // Reloading the entry page must not mutate anything before the drawer opens.
    await page.reload();
    expect(writes).toEqual([]);
    expect(requests).toEqual([]);
    await entry(page).press("Enter");
    await expect(nameField(page)).toBeFocused();
    await expect(drawer(page).getByText("Project ml / Save dashboard")).toBeVisible();
    await expect(nameField(page)).toHaveValue("Training overview");
    await expect(chartField(page, 1)).toHaveText("CPU utilization by Orb");
    await expect(chartField(page, 2)).toHaveText("Memory usage by Orb");
    await expect(rangeField(page)).toHaveText("Last 6 hours");
    await expect(drawer(page).getByText("Changing a saved chart leaves the underlying metric samples intact.")).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await expect(drawer(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await nameField(page).fill(" ");
    await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(drawer(page).getByText("Enter a dashboard name with 1 to 100 characters.")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await nameField(page).fill("Training overview");

    await chooseChart(page, 1, "Memory usage by Orb");
    await chooseChart(page, 2, "CPU utilization by Orb");
    await expect(chartField(page, 1)).toHaveText("Memory usage by Orb");
    await expect(chartField(page, 2)).toHaveText("CPU utilization by Orb");
    await rangeField(page).press("Enter");
    await page.getByRole("option", { name: "Last 1 day" }).press("Enter");
    await expect(rangeField(page)).toHaveText("Last 1 day");

    await submit(page).press("Enter");
    await expect(drawer(page)).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0].projectId).toBe("project-ml");
    expect(writes[0].dashboardId).toBe("dashboard-training");
    expect(writes[0].ifMatch).toBe('"dash-training-v1"');
    expect(writes[0].update.name).toBe("Training overview");
    expect(writes[0].update.charts.map(chart => chart.title)).toEqual(["Memory usage by Orb", "CPU utilization by Orb"]);
    expect(writes[0].update.charts.map(chart => chart.range)).toEqual(["1d", "1d"]);
    expect(writes[0].update.charts[0].query.metric).toBe("orb.memory.utilization");
    expect(requests).toEqual([]);

    await entry(page).press("Enter");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  });
}

test("O18 surfaces 412, keeps the draft and retries with the refreshed etag", async ({ page }) => {
  const { writes, requests } = await mount(page, { update: count => count === 1 ? 412 : 200 });
  await entry(page).press("Enter");
  await nameField(page).fill("Training overview v2");
  await submit(page).press("Enter");
  const alert = drawer(page).getByRole("alert");
  await expect(alert).toContainText("PRECONDITION_FAILED");
  await expect(alert).toContainText("precondition-412");
  await expect(nameField(page)).toHaveValue("Training overview v2");
  await expect(submit(page)).toBeEnabled();
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[0].ifMatch).toBe('"dash-training-v1"');
  expect(writes[1].ifMatch).toBe('"dash-training-v2"');
  expect(requests).toEqual([]);
});

test("O18 submits the chart at the slot position when a 412 refresh drops the selected chart", async ({ page }) => {
  const { writes } = await mount(page, { search: "?extra-chart", update: count => count === 1 ? 412 : 200 });
  await entry(page).press("Enter");
  await chooseChart(page, 2, "Peak CPU utilization by Orb");
  await expect(chartField(page, 2)).toHaveText("Peak CPU utilization by Orb");
  await submit(page).press("Enter");

  await expect(drawer(page).getByRole("alert")).toContainText("PRECONDITION_FAILED");
  await expect(chartField(page, 3)).toHaveCount(0);
  await expect(chartField(page, 2)).toHaveText("Memory usage by Orb");
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);

  expect(writes).toHaveLength(2);
  expect(writes[0].update.charts[1].title).toBe("Peak CPU utilization by Orb");
  expect(writes[1].update.charts.map(chart => chart.title)).toEqual(["CPU utilization by Orb", "Memory usage by Orb"]);
});

test("O18 saves with each chart's saved range without stamping a new range", async ({ page }) => {
  const { writes } = await mount(page);
  await entry(page).press("Enter");
  await rangeField(page).press("Enter");
  await page.getByRole("option", { name: "Each chart's saved range", exact: true }).press("Enter");
  await expect(rangeField(page)).toHaveText("Each chart's saved range");
  await submit(page).press("Enter");
  await expect(drawer(page)).toHaveCount(0);

  expect(writes).toHaveLength(1);
  const [cpu, memory] = writes[0].update.charts;
  expect(cpu).toMatchObject({ title: "CPU utilization by Orb", range: "6h" });
  expect(memory.title).toBe("Memory usage by Orb");
  expect(memory).not.toHaveProperty("range");
});

test("O18 closes with the X button without submitting", async ({ page }) => {
  const { writes, requests } = await mount(page);
  await entry(page).press("Enter");
  await button(drawer(page), "Close edit dashboard").click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});

test("O18 keeps Save dashboard closed for viewers while getDashboard data renders", async ({ page }) => {
  const { writes, requests } = await mount(page, { search: "?viewer" });
  await entry(page).press("Enter");
  await expect(nameField(page)).toHaveValue("Training overview");
  await expect(nameField(page)).toHaveAttribute("readonly", "");
  await expect(chartField(page, 1)).toBeDisabled();
  await expect(rangeField(page)).toBeDisabled();
  await expect(drawer(page).getByText("You need permission to edit dashboards.")).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await submit(page).click({ force: true });
  await expect(drawer(page)).toHaveCount(1);
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});
