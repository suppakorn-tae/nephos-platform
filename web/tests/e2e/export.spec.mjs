// Verifies that Chromium can load the exported dashboard over HTTP.

import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import nextConfig from "../../next.config.mjs";

test("the static export serves the dashboard", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Nephos" })).toBeVisible();
});

test("the trailing-slash Projects route and its image work from the export", async ({ request }) => {
  const html = await readFile(new URL("../../out/projects/index.html", import.meta.url), "utf8");
  const projects = await request.get("/projects/", { maxRedirects: 0 });
  expect(projects.status()).toBe(200);
  expect(await projects.text()).toBe(html);

  expect(nextConfig.images.unoptimized).toBe(true);
  expect(html).toMatch(/<img\b[^>]*\bsrc="\/nephos\.svg"/);
  const image = await request.get("/nephos.svg");
  await expect(image).toBeOK();
  expect(image.headers()["content-type"]).toContain("image/svg+xml");
});
