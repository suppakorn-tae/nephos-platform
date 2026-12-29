// Exercises expiry and explicit regeneration through the exported Nodes route.
/* global document, getComputedStyle, innerWidth, localStorage, sessionStorage */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { automation, automationHost, clock, csrf, discovery, disks, host,
  joinTokensPath, nodes, session } from "../fixtures/add-node";

const screenshots = process.env.JOIN_TOKEN_EXPIRED_SCREENSHOTS;
const fresh = {
  ...automation,
  token: "FIXTURE_REPLACEMENT",
  command: automation.command.replace(automation.token, "FIXTURE_REPLACEMENT"),
  expires_at: "2026-12-28T08:20:00Z",
};

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

async function mount(page, reply) {
  await page.clock.install({ time: Date.parse(clock) - 1000 });
  await page.clock.pauseAt(new Date(clock));
  const writes = [];
  const fixture = { admin: true };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push({ path, method: request.method(), body: request.postDataJSON(),
        key: request.headers()["idempotency-key"], csrf: request.headers()["x-csrf-token"] });
      expect(path).toBe(joinTokensPath);
      return reply(route, writes.length);
    }
    if (path === "/api/v1/auth/session") return route.fulfill({ json: session(fixture.admin) });
    if (path === "/api/v1/admin/nodes") return route.fulfill({ json: nodes });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/nodes/");
  return {
    writes, fixture,
    entry: page.getByRole("button", { name: "Add node", exact: true }),
    dialog: page.getByRole("dialog"),
  };
}

test("A42 discards the expired command and returns to the draft for explicit regeneration", async ({ page }) => {
  const { dialog, entry, writes } = await mount(page, (route, count) =>
    route.fulfill({ status: 201, json: count === 1 ? automation : fresh }));
  const filter = page.getByRole("textbox", { name: "Filter nodes" });
  await filter.fill("ced");
  await entry.press("Enter");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  await expect(name).toBeFocused();
  await name.fill(automationHost);
  await dialog.getByRole("checkbox", { name: "Select disks for automation" }).check();
  await devices.fill(disks.join("\n"));
  await generate.press("Enter");
  await expect(dialog.locator("pre code")).toHaveText(automation.command, { useInnerText: true });
  await capture(page, "issued-light-1440");

  await page.clock.runFor(Date.parse(automation.expires_at) - Date.parse(clock));
  const heading = dialog.getByRole("heading", { name: "Join token expired" });
  const close = dialog.getByRole("button", { name: "Close", exact: true }).last();
  const back = dialog.getByRole("button", { name: "Back to Add node" });
  await expect(heading).toBeFocused();
  await expect(dialog.getByText(automationHost, { exact: true })).toBeVisible();
  for (const device of disks) await expect(dialog.getByText(device, { exact: true })).toBeVisible();
  await expect(dialog.getByText("Expired", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Fresh join token required");
  await expect(dialog.locator("pre, time")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Copy join command" })).toHaveCount(0);
  await expect(dialog).not.toContainText(automation.token);
  await expect(close).toBeVisible();
  await expect(back).toBeEnabled();
  expect(writes).toHaveLength(1);

  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, family] of [["#add-node-title", "Inter Variable"], [".join-token-summary code", "IBM Plex Mono"]]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName === family && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  }
  await devtools.detach();

  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  await capture(page, "expired-light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "expired-dark-1440");
  await page.setViewportSize({ width: 320, height: 650 });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 650 });
  expect(await dialog.evaluate(element => element.scrollWidth <= innerWidth
    && document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(close).toBeInViewport();
  await expect(back).toBeInViewport();
  await capture(page, "expired-dark-320");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });

  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue(automationHost);
  await expect(devices).toHaveValue(disks.join("\n"));
  await expect(dialog.locator("pre")).toHaveCount(0);
  expect(writes).toHaveLength(1);
  await capture(page, "regeneration-draft-light-1440");
  await generate.press("Enter");
  await expect(dialog.locator("pre code")).toContainText(fresh.token);
  await expect(dialog).not.toContainText(automation.token);
  await capture(page, "regenerated-light-1440");
  expect(writes).toHaveLength(2);
  expect(new Set(writes.map(write => write.key)).size).toBe(2);
  for (const write of writes) {
    expect(write).toMatchObject({ path: joinTokensPath, method: "POST", csrf,
      key: expect.stringMatching(/^[\da-f-]{36}$/),
      body: { node_name: automationHost, disk_device: disks[0], additional_disk_devices: disks.slice(1) },
    });
  }
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
  await expect(filter).toHaveValue("ced");
  expect(writes).toHaveLength(2);
});

test("A42 handles an already expired response, reload and an administrator refusal", async ({ page }) => {
  const { dialog, entry, fixture, writes } = await mount(page, (route, count) => count <= 3
    ? route.fulfill({ status: 201, json: { ...discovery, expires_at: clock } })
    : route.fulfill({ status: 403, json: { code: "PERMISSION_DENIED" } }));
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  const openExpired = async (device) => {
    await entry.press("Enter");
    await name.fill(host);
    if (device) {
      await dialog.getByRole("checkbox", { name: "Select disks for automation" }).check();
      await dialog.getByRole("textbox", { name: "Device paths" }).fill(device);
    }
    await generate.press("Enter");
    await expect(dialog.getByRole("heading", { name: "Join token expired" })).toBeFocused();
    await expect(dialog.getByText(host, { exact: true })).toBeVisible();
    await expect(dialog.getByText(device ?? "Discovered on the new node", { exact: true })).toBeVisible();
    await expect(dialog.locator("pre")).toHaveCount(0);
  };

  await openExpired(disks[0]);
  await capture(page, "expired-single-device-light-1440");
  await dialog.getByRole("button", { name: "Close", exact: true }).last().press("Enter");
  await expect(entry).toBeFocused();
  await expect(dialog).toBeHidden();
  await openExpired();
  await page.reload();
  await expect(entry).toBeEnabled();
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(2);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })))
    .not.toContain(discovery.token);

  await openExpired();
  await dialog.getByRole("button", { name: "Back to Add node" }).press("Enter");
  await expect(name).toBeFocused();
  expect(writes).toHaveLength(3);
  await generate.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("active administrator session");
  await expect(generate).toBeDisabled();
  await generate.press("Enter");
  await capture(page, "regeneration-denied-light-1440");
  await page.keyboard.press("Escape");
  await expect(entry).toBeDisabled();
  fixture.admin = false;
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Only administrators");
  await expect(entry).toHaveCount(0);
  expect(writes).toHaveLength(4);
});
