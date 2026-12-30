// Exercises T16 from the G12 entry and keyboard using the production dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

const owner = {
  session: {
    account: { id: "0193e0a4-16f5-718c-88fd-bd59d1c86701", kind: "local", username: "tk", display_name: "TK" },
    is_admin: false, auth: "session", expires_at: "2026-12-26T09:00:00Z",
  },
  project: "ml · Model training",
  resources: ["dev-1", "train-3", "db-1", "web-1", "scratch-2", "ci-runner"].map((name, index) => ({
    name, running: index < 4, address: `10.0.1.${21 + index}`,
  })),
  searchKey: "/",
  canCreate: true,
};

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
          import { ShortcutsFixture } from "../fixtures/keyboard-shortcuts";
          createRoot(document.getElementById("fixture")).render(
            <ShortcutsFixture {...globalThis.t16Data}
              onOpenChange={open => globalThis.t16Events.push(open ? "open" : "close")}
              onCreate={() => globalThis.t16Events.push("create")} />
          );
        `,
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        loader: "tsx",
      },
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t16",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  openFixture: async ({ page, assets }, use) => {
    await use(async data => {
      const requests = [];
      page.on("request", request => {
        if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
          requests.push(`${request.method()} ${request.url()}`);
        }
      });
      await page.addInitScript(values => {
        globalThis.t16Data = values;
        globalThis.t16Events = [];
      }, data);
      await page.route("**/test-t16.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/test-t16/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Orbs</title>${assets.styles}<style>${assets.css}
          .t16-fixture-list { background: var(--surface); border: 1px solid var(--line); border-radius: var(--panel-radius); }
          .t16-fixture-controls { display: flex; flex-wrap: wrap; gap: var(--panel-gap); justify-content: space-between; padding: var(--panel-padding); }
          .t16-fixture table { width: 100%; border-collapse: collapse; }
          .t16-fixture :is(th, td) { height: var(--row-height); padding-inline: .5rem; text-align: start; border-block-start: 1px solid var(--line); }
        </style><div id="fixture"></div><script defer src="/test-t16.js"></script>` }));
      await page.goto("/test-t16/");
      await expect(page.getByRole("heading", { name: `Orbs (${data.resources.length})` })).toBeVisible();
      return { help: page.getByRole("button", { name: `Help, ${data.session.account.display_name}` }), requests };
    });
  },
});

const dialogOf = page => page.getByRole("dialog", { name: "Keyboard shortcuts" });
const eventsOf = page => page.evaluate(() => globalThis.t16Events);

test.use({ reducedMotion: "reduce" });

for (const [theme, width] of [
  ["light", 1440], ["dark", 1440], ["light", 1024], ["dark", 768], ["light", 390], ["dark", 320],
]) {
  test(`T16 opens from Help and restores focus at ${width}px in ${theme} mode`, async ({ page, openFixture }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const { help, requests } = await openFixture(owner);
    const filter = page.getByRole("textbox", { name: "Filter by name" });
    const dialog = dialogOf(page);
    const close = dialog.getByRole("button", { name: "Close" });

    await help.press("Enter");
    const entry = page.getByRole("group", { name: "Help menu" }).getByRole("button", { name: "Keyboard shortcuts" });
    await entry.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("kbd")).toHaveText(["/", "g", "s", "g", "p", "[", "c", "?", "Esc"]);
    await expect(dialog.getByText("then", { exact: true })).toHaveCount(2);
    await expect(dialog.locator("dd")).toHaveText([
      "Search", "Open the Services menu", "Switch project", "Pin or unpin the side menu",
      "Create in the current list", "Show this list", "Close a menu, drawer or dialog",
    ]);
    await expect(close).toBeFocused();
    await expect(close).toHaveCSS("outline-style", "solid");
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog.locator("dd").last()).toBeInViewport({ ratio: 1 });
    await expect(dialog).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");

    const [frame, keys, label, nextLabel] = await Promise.all([
      dialog.boundingBox(), dialog.locator("kbd").first().boundingBox(),
      dialog.locator("dd").first().boundingBox(), dialog.locator("dd").nth(1).boundingBox(),
    ]);
    // The reference has a centered 520 × 360 dialog, a 140px key column and 40px rows.
    expect(frame.x + frame.width / 2).toBeCloseTo(width / 2, 0);
    expect(frame.y + frame.height / 2).toBeCloseTo(450, 0);
    if (width === 1440) {
      expect(frame.width).toBeCloseTo(520, 0);
      expect(frame.height).toBeCloseTo(360, 0);
      expect(label.x - keys.x).toBeCloseTo(140, 0);
      expect(Math.abs(nextLabel.y - label.y - 40)).toBeLessThanOrEqual(1);
    }
    if (width < 768) {
      expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth
      && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    for (const [selector, familyName] of [
      [".keyboard-shortcuts .confirm-dialog-title", "Inter Variable"],
      [".keyboard-shortcuts kbd", "IBM Plex Mono"],
    ]) {
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
    }
    await devtools.detach();

    if (process.env.T16_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.T16_SCREENSHOTS, `T16-${theme}-${width}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("?");
    expect(await eventsOf(page)).toEqual(["open"]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(help).toBeFocused();
    await expect(help).toHaveAttribute("aria-expanded", "false");

    await filter.press("?");
    await expect(filter).toHaveValue("?");
    await expect(dialog).toBeHidden();
    await help.focus();
    await page.keyboard.press("?");
    await expect(close).toBeFocused();
    await close.click();
    await expect(help).toBeFocused();
    await expect(filter).toHaveValue("?");
    expect(await eventsOf(page)).toEqual(["open", "close", "open", "close"]);

    await page.keyboard.press("?");
    await expect(dialog).toBeVisible();
    await page.reload();
    await expect(help).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(filter).toHaveValue("");
    expect(await eventsOf(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T16 uses the active binding and omits shortcuts unavailable to the viewer", async ({ page, openFixture }) => {
  const viewer = {
    ...owner,
    session: { ...owner.session, account: { ...owner.session.account, display_name: "Mai Chen" } },
    project: "research · Telemetry",
    resources: [{ name: "sensor", running: false, address: "10.1.3.7" }],
    searchKey: "s",
    canCreate: false,
  };
  await openFixture(viewer);
  await expect(page.getByText(viewer.project)).toBeVisible();
  await expect(page.getByRole("cell", { name: "sensor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create Orb" })).toHaveCount(0);

  const railEntry = page.getByRole("link", { name: "Orbs" });
  await railEntry.focus();
  await railEntry.press("?");
  const dialog = dialogOf(page);
  await expect(dialog.locator("kbd").first()).toHaveText(viewer.searchKey);
  await expect(dialog.locator("dd")).toHaveCount(6);
  await expect(dialog.getByText("Create in the current list")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).press("Enter");
  await expect(railEntry).toBeFocused();
  expect(await eventsOf(page)).toEqual(["open", "close"]);
});
