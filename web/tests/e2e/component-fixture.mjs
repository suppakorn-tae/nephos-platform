// Serves the component fixture only inside Playwright, using the export's own styles.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

export const test = base.extend({
  // Playwright requires destructured fixture dependencies, including when there are none.
  // eslint-disable-next-line no-empty-pattern
  controlsAssets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/shared-controls.tsx", import.meta.url))],
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
    });
    await use({ styles: styles.join(""), script: bundle.outputFiles[0].text });
  }, { scope: "worker" }],

  openControls: async ({ page, controlsAssets }, use) => {
    await use(async (save = async () => true) => {
      await page.exposeFunction("saveInterface", save);
      await page.route("**/test-controls.js", route => route.fulfill({
        contentType: "text/javascript", body: controlsAssets.script,
      }));
      await page.route("**/test-controls/", route => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Shared controls fixture</title>${controlsAssets.styles}
          <script defer src="/test-controls.js"></script></head><body><div id="fixture"></div></body></html>`,
      }));
      expect((await page.goto("/test-controls/")).status()).toBe(200);
      await expect(page.getByRole("button", { name: "Remove interface" })).toBeVisible();
    });
  },
});
