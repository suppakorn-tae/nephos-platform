// Exercises A4 through the exported Nodes route, with fixture responses at the API boundary.
/* global document, getComputedStyle, innerWidth, innerHeight, navigator, localStorage, sessionStorage */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError, createClient } from "../data/client.ts";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("./fixtures/add-node.tsx", import.meta.url))],
  platform: "node", format: "esm", write: false,
});
const { automation, automationHost, clock, csrf, discovery, disks, draftRejection, host,
  indexedDiskRejection, joinTokensPath, nodes, session } =
  await import(`data:text/javascript,${encodeURIComponent(outputFiles[0].text)}`);

test("createJoinToken sends the key separately and validates the transient response", async () => {
  const key = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1ba0";
  const input = { node_name: host, idempotency_key: key };
  let response = discovery;
  const client = createClient(async (url, options) => {
    assert.equal(url, joinTokensPath);
    assert.equal(options.method, "POST");
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers["Idempotency-Key"], key);
    assert.deepEqual(JSON.parse(options.body), { node_name: host });
    return globalThis.Response.json(response, { status: 201 });
  });
  assert.deepEqual(await client.createJoinToken(input), discovery);
  response = { ...discovery, ca_sha256: undefined };
  assert.equal((await client.createJoinToken(input)).ca_sha256, undefined);
  for (const invalid of [{ command: "" }, { expires_at: "unknown" }, { ca_sha256: [] }, { vip_address: undefined }]) {
    response = { ...discovery, ...invalid };
    await assert.rejects(client.createJoinToken(input), error => error instanceof ApiError && error.status === 0);
  }
});

test("A4 renders the issued inputs and clears all command controls in the expired state", async () => {
  const renderBundle = await build({
    entryPoints: [fileURLToPath(new URL("../app/admin/nodes/add-node.tsx", import.meta.url))],
    bundle: true, platform: "node", format: "cjs", jsx: "automatic", write: false,
    packages: "external", loader: { ".css": "empty" },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", renderBundle.outputFiles[0].text)(
    createRequire(import.meta.url), module, module.exports,
  );
  const { AddNode } = module.exports;
  const idle = () => assert.fail("Rendering A4 cannot call an action");
  const render = (state, denied = false) => renderToStaticMarkup(createElement(AddNode, {
    state, denied, onGenerate: idle, onCopy: idle, onBack: idle, onClose: idle,
  }));
  const interactive = render({ kind: "ready", target: { host, devices: [] }, token: discovery });
  assert.match(interactive, /Run on juniper-04 to join ridge-lab \(192\.0\.2\.30\)\./);
  assert.ok(interactive.includes(`<pre><code>${discovery.command}</code></pre>`));
  assert.match(interactive, /One-time command<\/h3><time dateTime="2026-12-28T08:11:00Z"/i);
  assert.match(interactive, /aria-label="Copy join command"/);
  assert.match(interactive, /Choose and confirm it in the terminal/);
  assert.match(interactive, />Done</);
  assert.doesNotMatch(interactive, /--disk/);
  const unattended = render({ kind: "ready", target: { host: automationHost, devices: disks }, token: automation });
  assert.match(unattended, /larch-edge-27 to join coastal-edge-test-cluster \(198\.51\.100\.104\)/);
  assert.deepEqual(unattended.match(/--disk [^\s<]+/g), disks.map(disk => `--disk ${disk}`));
  assert.match(unattended, /one storage pool per device/);
  assert.match(unattended, /without further confirmation/);
  const expired = render({ kind: "expired", target: { host, devices: [] } });
  assert.match(expired, /Join token expired/);
  assert.doesNotMatch(expired, /FIXTURE_|Copy join command|<time/);
  const pending = render({ kind: "edit", pending: true });
  assert.match(pending, /<button(?=[^>]*disabled="")(?=[^>]*aria-label="Close")/);
  assert.match(pending, /<button[^>]*disabled=""[^>]*><span[^>]*>Cancel<\/span>/);
  const denied = render({ kind: "edit", error: "Administrator access required." }, true);
  assert.match(denied, /role="alert">Administrator access required/);
  assert.match(denied, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")[^>]*><span[^>]*>Generate join command/);
  const rejected = render({ kind: "edit", validation: { name: ["A node already has this name."], disks: [] } });
  assert.match(rejected, /aria-invalid="true" aria-describedby="add-node-host-error"/);
  assert.match(rejected, /id="add-node-host-error" class="validation-message">A node already has this name\./);
});

const evidence = process.env.ADD_NODE_SCREENSHOTS;
const exportRoot = fileURLToPath(new URL("../out/", import.meta.url));
const browserOptions = {
  skip: !evidence && (!existsSync(chromium.executablePath()) || !existsSync(join(exportRoot, "admin/nodes/index.html")))
    && "requires a static export and installed Chromium",
};

async function openFixture(t) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "light",
    reducedMotion: "reduce", timezoneId: "Asia/Bangkok", locale: "en-US",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await page.clock.install({ time: new Date(clock) });
  if (evidence) await mkdir(evidence, { recursive: true });
  const take = async name => {
    if (!evidence) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(evidence, name), animations: "disabled" });
  };

  const fixture = { admin: true, csrf, sessionReads: 0,
    status: 201, response: discovery, problem: { detail: "FIXTURE_PRIVATE_RESPONSE" } };
  const writes = [];
  await page.route("http://localhost/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/")) {
      const path = join(exportRoot, pathname.endsWith("/") ? `${pathname}index.html` : pathname);
      return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    }
    if (request.method() !== "GET") writes.push({ method: request.method(), pathname, body: request.postDataJSON(),
      key: request.headers()["idempotency-key"], csrf: request.headers()["x-csrf-token"] });
    if (pathname === joinTokensPath) {
      await fixture.pending;
      if (fixture.status === 0) return route.abort("failed");
      return fixture.status === 201 ? route.fulfill({ status: 201, json: fixture.response }) : route.fulfill({
        status: fixture.status, contentType: "application/problem+json", json: fixture.problem,
      });
    }
    if (pathname === "/api/v1/auth/session") {
      fixture.sessionReads++;
      return route.fulfill({ json: { ...session(fixture.admin), csrf_token: fixture.csrf } });
    }
    if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: nodes });
    return route.fulfill({ status: 404 });
  });

  await page.goto("http://localhost/admin/nodes/");
  return { page, take, fixture, writes };
}

test("A4 follows explicit issuance, focus, themes, expiry, reload and authorization", browserOptions, async t => {
  const { page, take, fixture, writes } = await openFixture(t);
  const entry = page.getByRole("button", { name: "Add node", exact: true });
  const filter = page.getByRole("textbox", { name: "Filter nodes" });
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  const commandLabel = dialog.getByRole("heading", { name: "One-time command" });
  const commandBlock = dialog.locator("pre");
  const ready = dialog.getByRole("heading", { name: "Join command ready" });
  const command = dialog.locator("pre code");
  const copy = dialog.getByRole("button", { name: "Copy join command" });
  const done = dialog.getByRole("button", { name: "Done" });
  const open = async value => {
    await entry.press("Enter");
    await expect(name).toBeFocused();
    await name.fill(value);
  };

  await expect(entry).toBeVisible();
  await entry.press("Enter");
  await expect(name).toBeFocused();
  await expect(generate).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Select disks for automation" })).not.toBeChecked();
  await expect(dialog.getByText(/asks you to confirm before initialization/)).toBeVisible();
  await expect(command).toHaveCount(0);
  await take("edit-light-1440.png");
  await name.fill("Invalid host");
  await generate.press("Enter");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await take("invalid-name-light-1440.png");
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
  await expect(dialog).toHaveCount(0);
  assert.equal(writes.length, 0);

  await open(host);
  let release;
  fixture.pending = new Promise(resolve => { release = resolve; });
  await generate.press("Enter");
  await expect(dialog.getByRole("button", { name: "Generating…" })).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await take("pending-1440.png");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await take("pending-escape-1440.png");
  for (const label of ["Close", "Cancel"]) {
    const button = dialog.getByRole("button", { name: label, exact: true });
    await expect(button).toBeDisabled();
    await button.click({ force: true });
    await expect(dialog).toBeVisible();
    await expect(name).toHaveValue(host);
    await take(`pending-${label.toLowerCase()}-1440.png`);
  }
  release();
  await expect(ready).toBeFocused();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body, { node_name: host });
  await expect(dialog.locator("header p")).toHaveText(`Run on ${host} to join ${discovery.cluster_name} (${discovery.vip_address}).`);
  await expect(dialog.locator("time")).toHaveAttribute("datetime", discovery.expires_at);
  await expect(dialog.locator("time")).toHaveText("Expires at 15:11 GMT+7");
  assert.equal(await command.textContent(), discovery.command);
  await expect(command).not.toContainText("--disk");
  await expect(dialog.getByText(/discovers storage on the new node.*confirm it in the terminal/)).toBeVisible();
  await expect(done).toBeVisible();
  await expect(copy).toBeVisible();
  const [headingBox, expiryBox] = await Promise.all([
    commandLabel.boundingBox(), dialog.locator("time").boundingBox(),
  ]);
  assert.ok(expiryBox.x > headingBox.x + headingBox.width && Math.abs(expiryBox.y - headingBox.y) <= 2);

  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const renderedFonts = async selector => {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    return fonts.filter(font => font.glyphCount > 0);
  };
  const verifyCommandTypography = async state => {
    await page.evaluate(() => document.fonts.ready);
    const [labelFonts, codeFonts] = await Promise.all([
      renderedFonts("#add-node-command-title"), renderedFonts(".add-node-command code"),
    ]);
    const labelFamilies = labelFonts.map(font => font.familyName);
    const codeFamilies = codeFonts.map(font => font.familyName);
    t.diagnostic(`${state} rendered fonts: ${labelFamilies.join(", ")} / ${codeFamilies.join(", ")}`);
    assert.deepEqual(labelFamilies, ["Inter Variable"]);
    assert.deepEqual(codeFamilies, ["IBM Plex Mono"]);
    assert.ok([...labelFonts, ...codeFonts].every(font => font.isCustomFont), "Both faces are loaded web fonts");
    assert.deepEqual(await command.evaluate(element => {
      const { fontSize, lineHeight } = getComputedStyle(element);
      return [fontSize, lineHeight];
    }), ["12px", "18px"]);
  };
  await verifyCommandTypography("Discovery");
  await take("light-1440.png");
  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  assert.notEqual(await dialog.evaluate(element => getComputedStyle(element).backgroundColor), light);
  const surface = dialog.locator(".add-node-command");
  await expect(surface).toHaveCSS("border-top-style", "solid");
  await expect(surface).toHaveCSS("border-top-width", "1px");
  assert.notEqual(await surface.evaluate(element => getComputedStyle(element).borderTopColor),
    await dialog.evaluate(element => getComputedStyle(element).backgroundColor));
  await take("dark-1440.png");
  await page.setViewportSize({ width: 320, height: 900 });
  await take("dark-320.png");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("Command copied.");
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), discovery.command);
  await take("copied-1440.png");
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "writeText", {
    configurable: true, value: () => Promise.reject(new Error("Fixture clipboard failure")),
  }));
  await copy.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("Could not copy the command.");
  await take("copy-failed-dark-1440.png");
  await page.evaluate(() => { delete navigator.clipboard.writeText; });
  await done.press("Enter");
  await expect(entry).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await filter.fill("ced");

  await open(automationHost);
  const automationChoice = dialog.getByRole("checkbox", { name: "Select disks for automation" });
  const diskStatus = dialog.getByRole("status");
  const diskWarning = /initializes the selected disks without further confirmation/;
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  await expect(diskStatus).toHaveText(/asks you to confirm before initialization/);
  await page.keyboard.press("Tab");
  await expect(automationChoice).toBeFocused();
  await page.keyboard.press("Space");
  await expect(automationChoice).toBeChecked();
  await expect(diskStatus).toBeVisible();
  await expect(diskStatus).toHaveText(diskWarning);
  await page.keyboard.press("Tab");
  await expect(devices).toBeFocused();
  await expect(devices).toHaveAccessibleDescription(diskWarning);
  await expect(devices).toHaveAccessibleDescription(/Enter one disk or partition path per line, in pool order/);
  await devices.fill(disks.join("\n"));
  await take("automation-edit-dark-1440.png");
  await page.emulateMedia({ colorScheme: "light" });
  await take("automation-edit-light-1440.png");
  await page.setViewportSize({ width: 320, height: 900 });
  await take("automation-edit-light-320.png");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await devices.fill(`${disks[0]}\n${disks[0]}`);
  await generate.press("Enter");
  await expect(devices).toBeFocused();
  await expect(devices).toHaveAttribute("aria-invalid", "true");
  await expect(devices).toHaveAccessibleDescription(diskWarning);
  await expect(devices).toHaveAccessibleDescription(/Enter distinct device paths under \/dev, one per line/);
  assert.equal(writes.length, 1);
  await take("invalid-disks-dark-1440.png");
  await devices.fill(disks.join("\n"));
  fixture.status = 409;
  await generate.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("An unused token may remain valid until it expires.");
  await expect(generate).toBeFocused();
  await expect(devices).toHaveValue(disks.join("\n"));
  await expect(dialog).not.toContainText("FIXTURE_PRIVATE_RESPONSE");
  assert.equal(writes.length, 2);
  await take("failed-409-1440.png");

  fixture.status = 201;
  fixture.response = automation;
  await generate.press("Enter");
  await expect(ready).toBeFocused();
  await expect(dialog.locator("header p")).toHaveText(`Run on ${automationHost} to join ${automation.cluster_name} (${automation.vip_address}).`);
  await expect(dialog.locator("time")).toHaveAttribute("datetime", automation.expires_at);
  assert.equal(await command.textContent(), automation.command);
  assert.deepEqual((await command.textContent()).match(/--disk \S+/g), disks.map(disk => `--disk ${disk}`));
  assert.deepEqual(writes[2].body, { node_name: automationHost, disk_device: disks[0], additional_disk_devices: disks.slice(1) });
  await expect(dialog.getByText(/verifies the selected devices/)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await expect(copy).toHaveAccessibleDescription(/initializes one storage pool per device without further confirmation/);
  await verifyCommandTypography("Automation");
  await take("automation-dark-1440.png");
  await page.emulateMedia({ colorScheme: "light" });
  await take("automation-light-1440.png");
  await page.emulateMedia({ colorScheme: "dark" });

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const target of [dialog, command, copy, done]) {
      const bounds = await target.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width
        && bounds.y >= 0 && bounds.y + bounds.height <= 900, `Drawer content fits at ${width}px`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await commandBlock.evaluate(element => element.scrollWidth <= element.clientWidth
      && element.scrollHeight <= element.clientHeight), `Command fits its block at ${width}px`);
    const [blockBounds, copyBounds] = await Promise.all([commandBlock.boundingBox(), copy.boundingBox()]);
    assert.ok(blockBounds.x + blockBounds.width <= copyBounds.x, `Copy control clears command at ${width}px`);
  }
  assert.ok((await copy.boundingBox()).width >= 44);
  await take("automation-dark-320.png");
  await page.setViewportSize({ width: 390, height: 650 });
  await page.emulateMedia({ colorScheme: "light" });
  assert.ok(await done.evaluate(element => element.getBoundingClientRect().bottom <= innerHeight));
  await take("automation-light-390.png");

  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
  await expect(filter).toHaveValue("ced");
  await expect(command).toHaveCount(0);
  await take("closed-light-390.png");
  await open(host);
  fixture.response = discovery;
  await generate.press("Enter");
  await expect(ready).toBeFocused();
  await page.reload();
  await expect(entry).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  assert.equal(writes.length, 4);
  assert.equal(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes("FIXTURE_")), false);
  assert.equal(new URL(page.url()).search, "");

  await open(host);
  await generate.press("Enter");
  await expect(ready).toBeFocused();
  await page.clock.fastForward(61_000);
  await expect(dialog.getByRole("heading", { name: "Join token expired" })).toBeFocused();
  await expect(command).toHaveCount(0);
  await expect(copy).toHaveCount(0);
  await take("expired-light-390.png");
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(entry).toBeFocused();
  assert.equal(writes.length, 5);

  fixture.status = 403;
  fixture.problem = { code: "PERMISSION_DENIED" };
  await open(host);
  await generate.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("administrator session");
  await expect(generate).toBeDisabled();
  await take("refused-light-390.png");
  await generate.press("Enter");
  await page.keyboard.press("Escape");
  await expect(entry).toBeDisabled();
  assert.equal(writes.length, 6);
  fixture.admin = false;
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Only administrators");
  await expect(entry).toHaveCount(0);
  await take("denied-light-390.png");
  assert.equal(writes.length, 6);
  assert.equal(new Set(writes.map(write => write.key)).size, writes.length);
  for (const write of writes) {
    assert.equal(write.pathname, joinTokensPath);
    assert.equal(write.method, "POST");
    assert.equal(write.csrf, csrf);
    assert.match(write.key, /^[\da-f-]{36}$/);
  }
});

test("A4 refreshes a stale CSRF token and waits for an explicit retry with the same draft", browserOptions, async t => {
  const { page, take, fixture, writes } = await openFixture(t);
  const entry = page.getByRole("button", { name: "Add node", exact: true });
  await entry.press("Enter");
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const automationChoice = dialog.getByRole("checkbox", { name: "Select disks for automation" });
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  await name.fill(automationHost);
  await automationChoice.check();
  await devices.fill(disks.join("\n"));
  const initialReads = fixture.sessionReads;
  fixture.csrf = "fixture-refreshed-csrf";
  fixture.status = 403;
  fixture.problem = { code: "CSRF_MISMATCH", request_id: "fixture-csrf-mismatch" };
  await generate.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("Your session was refreshed. Generate the join command again.");
  await expect(dialog.getByRole("alert")).toContainText("Request ID fixture-csrf-mismatch.");
  await expect(generate).toBeEnabled();
  await expect(name).toHaveValue(automationHost);
  await expect(automationChoice).toBeChecked();
  await expect(devices).toHaveValue(disks.join("\n"));
  await expect(dialog.locator("pre")).toHaveCount(0);
  assert.equal(fixture.sessionReads, initialReads + 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].csrf, csrf);
  await take("csrf-retry-light-1440.png");

  fixture.status = 201;
  fixture.response = automation;
  await generate.press("Enter");
  await expect(dialog.getByRole("heading", { name: "Join command ready" })).toBeFocused();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].csrf, fixture.csrf);
  assert.notEqual(writes[1].key, writes[0].key);
  assert.deepEqual(writes[1].body, writes[0].body);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(entry).toBeEnabled();
});

test("A4 preserves rejected drafts and focuses visible server validation errors", browserOptions, async t => {
  const { page, take, fixture, writes } = await openFixture(t);
  await page.setViewportSize({ width: 390, height: 700 });
  const entry = page.getByRole("button", { name: "Add node", exact: true });
  await expect(entry).toBeVisible();
  await entry.press("Enter");

  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const automationChoice = dialog.getByRole("checkbox", { name: "Select disks for automation" });
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  const formAlert = dialog.getByRole("alert");
  const command = dialog.locator("pre code");
  const revisedDevices = [disks[0], "/dev/disk/by-id/nvme-replacement"];

  await expect(name).toBeFocused();
  await name.fill(automationHost);
  await automationChoice.check();
  await devices.fill(disks.join("\n"));
  fixture.problem = indexedDiskRejection;
  fixture.status = indexedDiskRejection.status;
  await generate.press("Enter");
  await expect(devices).toBeFocused();
  await expect(devices).toHaveAttribute("aria-invalid", "true");
  await expect(devices).toHaveAccessibleDescription(/Device 2: This device is in use\./);
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveValue(automationHost);
  await expect(devices).toHaveValue(disks.join("\n"));
  await expect(command).toHaveCount(0);
  await expect(dialog).not.toContainText("An unused token");
  await take("server-disk-rejected-light-390.png");

  await devices.fill(revisedDevices.join("\n"));
  await expect(devices).not.toHaveAttribute("aria-invalid", "true");
  await expect(dialog).not.toContainText("This device is in use.");
  await page.clock.fastForward(5_000);
  assert.equal(writes.length, 1);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  fixture.problem = draftRejection;
  fixture.status = draftRejection.status;
  await generate.press("Enter");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue(automationHost);
  await expect(name).toHaveAccessibleDescription(/A node already has this name\./);
  await expect(devices).toHaveValue(revisedDevices.join("\n"));
  await expect(devices).toHaveAccessibleDescription(/Choose a whole device or usable partition\..*The selected devices overlap\./);
  await expect(formAlert).toContainText("Review your draft");
  await expect(formAlert).toContainText("Request ID fixture-join-validation.");
  await expect(dialog).not.toContainText(/FIXTURE_PRIVATE|An unused token/);
  assert.deepEqual(writes[1].body, {
    node_name: automationHost, disk_device: revisedDevices[0], additional_disk_devices: revisedDevices.slice(1),
  });
  await take("server-draft-rejected-dark-1440.png");

  await name.fill(host);
  await expect(name).toBeFocused();
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await expect(devices).toHaveAttribute("aria-invalid", "true");
  await automationChoice.uncheck();
  await expect(devices).toHaveCount(0);
  assert.equal(writes.length, 2);

  fixture.problem = { ...draftRejection, status: 422, code: "FAILED_PRECONDITION",
    request_id: "fixture-join-hidden-disk", violations: indexedDiskRejection.violations };
  fixture.status = fixture.problem.status;
  await generate.press("Enter");
  await expect(formAlert).toContainText("Request ID fixture-join-hidden-disk.");
  await expect(generate).toBeFocused();
  await expect(devices).toHaveCount(0);
  await expect(dialog).not.toContainText(/This device is in use|An unused token/);
  await expect(name).toHaveValue(host);
  assert.equal(writes.length, 3);

  fixture.status = 0;
  await generate.press("Enter");
  await expect(formAlert).toContainText("An unused token may remain valid until it expires.");
  await expect(generate).toBeFocused();
  await expect(name).toHaveValue(host);
  await expect(command).toHaveCount(0);
  await page.clock.fastForward(5_000);
  await take("response-lost-dark-1440.png");
  assert.equal(writes.length, 4);

  fixture.status = 201;
  await generate.press("Enter");
  await expect(dialog.getByRole("heading", { name: "Join command ready" })).toBeFocused();
  assert.equal(await command.textContent(), discovery.command);
  assert.deepEqual(writes[4].body, { node_name: host });
  assert.equal(new Set(writes.map(write => write.key)).size, 5);
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
  await expect(command).toHaveCount(0);
});

test("A4 validates on blur and rechecks touched fields until corrected", browserOptions, async t => {
  const { page, take, writes } = await openFixture(t);
  await page.getByRole("button", { name: "Add node", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  await name.fill("Bad");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await name.press("Tab");
  await expect(name).toHaveAccessibleDescription(/Start with a letter/);
  await name.fill("2bad");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await take("invalid-name-correction-light-1440.png");
  await name.fill(host);
  await expect(name).not.toHaveAttribute("aria-invalid", "true");

  await dialog.getByRole("checkbox").check();
  await devices.fill("/dev/");
  await expect(devices).not.toHaveAttribute("aria-invalid", "true");
  await devices.press("Tab");
  await expect(devices).toHaveAccessibleDescription(/Enter distinct device paths/);
  await devices.fill([disks[0], disks[0]].join("\n"));
  await expect(devices).toHaveAttribute("aria-invalid", "true");
  await take("invalid-disks-correction-light-1440.png");
  await devices.fill(disks.join("\n"));
  await expect(devices).not.toHaveAttribute("aria-invalid", "true");
  assert.equal(writes.length, 0);
});

test("A4 releases a stalled request after 30 seconds without retrying or losing the draft", browserOptions, async t => {
  const { page, take, fixture, writes } = await openFixture(t);
  const entry = page.getByRole("button", { name: "Add node", exact: true });
  await entry.press("Enter");
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Name", exact: true });
  const devices = dialog.getByRole("textbox", { name: "Device paths" });
  const generate = dialog.getByRole("button", { name: "Generate join command" });
  await name.fill(automationHost);
  await dialog.getByRole("checkbox").check();
  await devices.fill(disks.join("\n"));
  const { promise, resolve } = Promise.withResolvers();
  fixture.pending = promise;
  try {
    await generate.press("Enter");
    await expect.poll(() => writes.length).toBe(1);
    await page.clock.fastForward(20_000);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await take("pending-automation-light-1440.png");
    await page.clock.fastForward(10_000);
    await expect(dialog.getByRole("alert")).toContainText("An unused token may remain valid until it expires.");
    await expect(generate).toBeEnabled();
    await expect(name).toBeEditable();
    await expect(name).toHaveValue(automationHost);
    await expect(devices).toBeEditable();
    await expect(devices).toHaveValue(disks.join("\n"));
    for (const label of ["Close", "Cancel"]) {
      await expect(dialog.getByRole("button", { name: label, exact: true })).toBeEnabled();
    }
    await take("timeout-light-1440.png");
  } finally {
    resolve();
  }
  await page.clock.fastForward(60_000);
  await expect(dialog.locator("pre")).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toContainText("Could not confirm token issuance");
  assert.equal(writes.length, 1);
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
});
