// Verifies U41-O26 audit event details through the project activity entry using compiled dashboard styles.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

// Freeze the browser clock so the entry's relative "Today/Yesterday" labels do not depend
// on when CI runs, matching the audit-log family spec.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const history = "/ml/event-history/";
let fixture;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/audit-event-details.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/o26",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  fixture = { styles: styles.join(""), js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text };
});

async function mount(page) {
  const intents = [];
  const requests = [];
  await page.exposeFunction("observeAuditIntent", intent => { intents.push(intent); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.url());
    }
  });
  await page.route("**/api/**", route => route.abort());
  for (const [extension, contentType] of [["js", "text/javascript"], ["css", "text/css"]]) {
    await page.route(`**/o26-fixture.${extension}`, route => route.fulfill({ contentType, body: fixture[extension] }));
  }
  await page.route(url => url.pathname === history, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Event history</title>${fixture.styles}
      <link rel="stylesheet" href="/o26-fixture.css"><script defer src="/o26-fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  return { intents, requests };
}

const control = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Audit event details" });

for (const [label, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`O26 opens the selected audit event from Event history in ${label}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    await page.goto(history);
    const entry = control(page, "Snapshot before-upgrade");
    await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
    await expect(page.getByText("Today, 09:02")).toBeVisible();
    await entry.press("Enter");

    const dialog = drawer(page);
    await expect(dialog.getByRole("heading", { name: "Audit event details" })).toBeFocused();
    await expect(dialog.getByText("Project ml")).toBeVisible();
    await expect(dialog.getByRole("definition")).toHaveText([
      "Snapshot created", "Tae", "dev-1", "before-upgrade", "Succeeded",
    ]);
    await expect(dialog.getByRole("heading", { name: "Next step" })).toBeVisible();
    await expect(dialog.getByText("Use the resource name and event time to find related activity on the Orb.")).toBeVisible();
    await expect(control(page, "Close audit event details")).toBeVisible();
    await expect(control(page, "Close")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      return [...globalThis.document.fonts].some(font => font.family.startsWith("Inter") && font.status === "loaded");
    })).toBe(true);
    await dialog.getByRole("heading", { name: "Audit event details" }).blur();
    await page.screenshot({ path: info.outputPath(`U41-O26-${label}.png`) });

    // The heading, the close icon, the scrollable body and the footer Close form the order.
    await dialog.getByRole("heading", { name: "Audit event details" }).focus();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close audit event details")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("region", { name: "Audit event details" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close")).toBeFocused();
    await page.keyboard.press(label === "dark" ? "Escape" : "Enter");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
    await expect.poll(() => intents).toEqual([{ type: "select", value: 6 }, { type: "close", value: 6 }]);

    await entry.press("Enter");
    await expect(dialog).toBeVisible();
    await expect.poll(() => intents.at(-1)).toEqual({ type: "select", value: 6 });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(intents).toHaveLength(3);
    expect(requests).toEqual([]);
  });
}

test("O26 renders changed project values and follows permission changes and read failures", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { requests } = await mount(page);
  const dialog = drawer(page);

  await page.goto(history + "?alternate");
  const entry = control(page, "Orb web-0");
  await entry.press("Enter");
  await expect(dialog.getByText("Project Research")).toBeVisible();
  await expect(dialog.getByRole("definition")).toHaveText(["Root disk deleted with it", "Casey", "web-0"]);
  await expect(dialog.getByRole("heading", { name: "Next step" })).toHaveCount(0);
  await control(page, "Close audit event details").press("Enter");
  await expect(entry).toBeFocused();

  // Revoked access after selection: the drawer keeps the exit and hides every detail.
  await page.goto(history + "?alternate&revoked");
  await control(page, "Orb web-0").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("You don’t have permission to view audit events in this project.");
  await expect(dialog.getByRole("alert")).toContainText("audit-event-details-fixture");
  await expect(dialog.getByRole("definition")).toHaveCount(0);
  await expect(dialog.getByText("Casey", { exact: true })).toHaveCount(0);
  await control(page, "Close").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Event history" })).toBeFocused();

  await page.goto(history + "?error");
  await control(page, "Orb web-0").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("audit-event-details-fixture");
  await control(page, "Close audit event details").press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
