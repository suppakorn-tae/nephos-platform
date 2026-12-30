// Exercises the T15 entry, dismissal and discard using the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

const owner = { project: { name: "ml", description: "Model training" }, canEdit: true, destination: "Project" };
const viewer = { project: { name: "research", description: "Telemetry" }, canEdit: false, destination: "Overview" };
const screenshots = process.env.T15_SCREENSHOTS;
const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      stdin: {
        contents: `
          import { createRoot } from "react-dom/client";
          import { SettingsFixture } from "../fixtures/unsaved-changes";
          createRoot(document.getElementById("fixture")).render(
            <SettingsFixture {...globalThis.t15Data} onLeave={globalThis.t15Leave} onSave={globalThis.t15Save} />
          );
        `,
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        loader: "tsx",
      },
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t15",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  openFixture: async ({ page, assets }, use) => {
    await use(async (data, failFirst = false) => {
      const events = [];
      await page.exposeFunction("t15Leave", () => {
        events.push("leave");
        if (failFirst && events.length === 1) throw new Error("Destination unavailable");
      });
      await page.exposeFunction("t15Save", () => { events.push("save"); });
      await page.addInitScript(values => { globalThis.t15Data = values; }, data);
      await page.route("**/api/**", route => {
        events.push(route.request().method());
        return route.abort();
      });
      await page.route("**/test-t15.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/test-t15/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Settings</title>${assets.styles}<style>${assets.css}
          .t15-fixture { padding-block-start: .5rem; }
          .t15-fixture .settings-crumbs { align-items: center; }
          .t15-fixture .settings-crumbs .dashboard-button { color: var(--accent-text); }
          .t15-fixture h1 { display: flex; align-items: center; gap: .625rem; }
        </style><div id="fixture"></div><script defer src="/test-t15.js"></script>` }));
      await page.goto("/test-t15/");
      await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
      return events;
    });
  },
});

test.use({ reducedMotion: "reduce" });

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["dark", 320]]) {
  test(`T15 keeps the draft until explicit discard at ${width}px in ${theme} mode`, async ({ page, openFixture }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const events = await openFixture(owner);
    const name = page.getByRole("textbox", { name: "Project name" });
    const trigger = page.getByRole("button", { name: owner.destination, exact: true });
    const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" });
    const keepEditing = dialog.getByRole("button", { name: "Keep editing" });
    const leave = dialog.getByRole("button", { name: "Leave", exact: true });
    const close = dialog.getByRole("button", { name: "Close" });

    await name.fill("ml-train");
    await trigger.press("Enter");
    await expect(dialog).toHaveAccessibleDescription("You changed the project name. If you leave, the change is lost.");
    await expect(keepEditing).toBeFocused();
    await expect(keepEditing).toHaveCSS("outline-style", "solid");
    for (const control of [dialog, close, keepEditing, leave]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await expect(dialog).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    const [frame, safe, discard] = await Promise.all([dialog.boundingBox(), keepEditing.boundingBox(), leave.boundingBox()]);
    // The PNG centers the modal and places the destructive action to the right of Keep editing.
    expect(frame.x + frame.width / 2).toBeCloseTo(width / 2, 0);
    expect(frame.y + frame.height / 2).toBeCloseTo(450, 0);
    if (width === 1440) {
      expect(frame.width).toBeCloseTo(460, 0);
      expect(frame.height).toBeGreaterThanOrEqual(165);
      expect(frame.height).toBeLessThanOrEqual(195);
      expect(discard.x).toBeGreaterThan(safe.x + safe.width);
      expect(discard.y).toBeCloseTo(safe.y, 0);
    } else {
      expect(discard.y).toBeGreaterThan(safe.y + safe.height);
      expect(discard.height).toBeGreaterThanOrEqual(44);
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth
        && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    }
    if (screenshots) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(screenshots, `T15-${theme}-${width}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(leave).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(keepEditing).toBeFocused();
    for (const dismiss of [() => keepEditing.press("Enter"), () => page.keyboard.press("Escape"), () => close.click()]) {
      await dismiss();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(name).toHaveValue("ml-train");
      expect(events).toEqual([]);
      await trigger.press("Enter");
    }

    await page.reload();
    await expect(dialog).toBeHidden();
    await expect(name).toHaveValue(owner.project.name);
    expect(events).toEqual([]);
    await name.fill("ml-train");
    await trigger.press("Enter");
    await leave.click();
    await expect(page.getByRole("heading", { name: owner.destination })).toBeVisible();
    expect(events).toEqual(["leave"]);
    await page.getByRole("button", { name: "Return to settings" }).click();
    await expect(name).toHaveValue(owner.project.name);
  });
}

test("T15 uses the current field impact and keeps the draft after a failed exit", async ({ page, openFixture }) => {
  const data = { ...viewer, canEdit: true };
  const events = await openFixture(data, true);
  const description = page.getByRole("textbox", { name: "Description optional" });
  const trigger = page.getByRole("button", { name: data.destination });
  const dialog = page.getByRole("alertdialog");
  await expect(page.getByRole("textbox", { name: "Project name" })).toHaveValue(data.project.name);
  await expect(description).toHaveValue(data.project.description);
  await description.fill("New telemetry collection");
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  await trigger.click();
  await expect(dialog).toHaveAccessibleDescription("You changed the project description. If you leave, the change is lost.");
  await dialog.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Couldn’t leave. Try again or keep editing.");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(trigger).toBeFocused();
  await expect(description).toHaveValue("New telemetry collection");
  await trigger.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page.getByRole("heading", { name: data.destination })).toBeVisible();
  expect(events).toEqual(["leave", "leave"]);
});

test("read-only Settings follows viewer permissions and leaves without a discard prompt", async ({ page, openFixture }) => {
  const events = await openFixture(viewer);
  const name = page.getByRole("textbox", { name: "Project name" });
  await expect(name).toHaveValue(viewer.project.name);
  await expect(name).not.toBeEditable();
  await expect(page.getByRole("textbox", { name: "Description optional" })).not.toBeEditable();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByRole("button", { name: viewer.destination }).press("Enter");
  await expect(page.getByRole("heading", { name: viewer.destination })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(events).toEqual(["leave"]);
});
