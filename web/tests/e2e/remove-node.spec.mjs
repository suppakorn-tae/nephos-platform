import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { downNode, alternateDownNode } from "../fixtures/node-down-data";

const path = "/test-a7/";
let styles, js, css;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/remove-node.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a7", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  css = outputFiles.find(file => file.path.endsWith(".css")).text;
  js = outputFiles.find(file => file.path.endsWith(".js")).text;
});

async function mount(page, { alternate = false, viewer = false, respond } = {}) {
  const node = alternate ? alternateDownNode : downNode;
  const intent = { node: node.id, etag: alternate ? '"archive-version-3"' : '"forge-version-2"' };
  const actions = [];
  const writes = [];
  await page.exposeFunction("observeRemoveNode", (payload, action) => {
    actions.push([action, payload]);
    return respond?.(action);
  });
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
    if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [node], total_size: 1 } });
    if (pathname === `/api/v1/admin/nodes/${node.id}`) {
      return route.fulfill({ json: node, headers: { ETag: intent.etag } });
    }
    if (pathname === "/test-a7.js") return route.fulfill({ contentType: "text/javascript", body: js });
    if (pathname === "/test-a7.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname !== path) return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A7 fixture</title>${styles}<link rel="stylesheet" href="/test-a7.css">
      </head><body><div id="fixture"></div><script src="/test-a7.js"></script></body></html>` });
  });
  await page.goto(`${path}?${alternate ? "alternate&" : ""}${viewer ? "viewer" : ""}`);
  const row = page.getByRole("table").getByRole("button", { name: node.name, exact: true });
  await row.press("Enter");
  const overview = page.getByRole("region", { name: "Node overview" });
  const entry = overview.getByRole("button", { name: "Remove node", exact: true });
  const heading = overview.getByRole("heading", { name: node.name, exact: true });
  const dialog = page.getByRole("dialog", { name: `Remove ${node.name} from ${alternate ? "archive-lab" : "homelab"}?` });
  const control = name => dialog.getByRole("button", { name, exact: true });
  const cancel = control("Cancel");
  const input = dialog.getByRole("textbox", { name: `Type ${node.name} to confirm` });
  const confirm = control(`Remove ${node.name}`);
  async function open() {
    await entry.press("Enter");
    await expect(cancel).toBeFocused();
  }
  return { node, intent, actions, writes, row, entry, heading, dialog, control, cancel, input, confirm, open };
}

test("A7 opens from node Overview and dispatches only after exact, explicit confirmation", async ({ page }) => {
  const { node, intent, actions, writes, row, entry, dialog, control, cancel, input, confirm, open } = await mount(page);
  await expect(dialog).toBeHidden();
  await open();
  await expect(dialog).toHaveAccessibleDescription(/Its certificate is revoked.*Its 7 Orbs and their disks/);
  await expect(input).toHaveAttribute("placeholder", "Enter the node name");
  await page.keyboard.press("Shift+Tab");
  await expect(input).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(control("Close")).toBeFocused();
  await expect(control("Close")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await input.fill(node.name.toUpperCase());
  await expect(confirm).toBeDisabled();
  await input.fill(node.name);
  await input.press("Enter");
  expect(actions).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();
  await open();
  await expect(input).toHaveValue("");
  await cancel.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();

  await open();
  await input.fill(node.name);
  await confirm.press("Enter");
  await expect(dialog).toBeHidden();
  expect(actions).toEqual([["confirm", intent]]);
  await open();
  await input.fill(node.name);
  await page.reload();
  await expect(row).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(actions).toEqual([["confirm", intent]]);
  expect(writes).toEqual([]);
});

for (const [kind, label, detail] of [
  ["blocked", "Removal blocked", "The node still serves a configured address."],
  ["missing-serving-interface", "Serving interface unavailable", "Refresh the node’s serving interfaces."],
]) {
  test(`A7 renders ${kind} and scopes explicit recovery to the reviewed node`, async ({ page }) => {
    const result = Promise.withResolvers();
    const { node, intent, actions, writes, dialog, control, input, confirm, open } = await mount(page, {
      alternate: true, respond: action => action === "confirm" ? result.promise : undefined,
    });
    await open();
    await expect(dialog).toHaveAccessibleDescription(/Its 1 Orb and its disks/);
    await input.fill(node.name);
    await confirm.press("Enter");
    const pending = control("Removing…");
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await pending.press("Enter");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    expect(actions).toEqual([["confirm", intent]]);

    const denied = kind === "blocked";
    result.resolve({ failure: { kind, problem: { title: label, detail, request_id: `req-${kind}` } }, canRemove: !denied });
    const message = dialog.getByRole("alert");
    await expect(message).toContainText(label);
    await expect(message).toContainText(detail);
    await expect(message).toContainText(`Request ID req-${kind}`);
    await expect(confirm).toBeDisabled();
    const retry = control("Retry");
    expect(actions).toEqual([["confirm", intent]]);
    if (denied) {
      await expect(retry).toBeDisabled();
      await retry.press("Enter");
      expect(actions).toEqual([["confirm", intent]]);
    } else {
      await retry.press("Enter");
      await expect(message).toBeHidden();
      await expect(input).toHaveValue("");
      await expect(confirm).toBeDisabled();
      expect(actions).toEqual([["confirm", intent], ["retry", intent]]);
    }
    await control("Close").press("Enter");
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([]);
  });
}

test("A7 entry is absent without removal permission", async ({ page }) => {
  const { entry, heading, dialog, actions, writes } = await mount(page, { alternate: true, viewer: true });
  await expect(heading).toBeVisible();
  await expect(entry).toHaveCount(0);
  await expect(dialog).toBeHidden();
  expect(actions).toEqual([]);
  expect(writes).toEqual([]);
});

test("A7 matches the centered reference in both themes and fits at 320px", async ({ page }, testInfo) => {
  const { entry, dialog, input, confirm, cancel, control } = await mount(page);
  await entry.click();
  await expect(cancel).toBeFocused();
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".remove-node-dialog h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont)).toBe(true);
  await cdp.detach();

  const capture = name => page.screenshot({ path: join(process.env.A7_EVIDENCE_DIR ?? testInfo.outputDir, name) });
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await expect(dialog).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await capture(`A7-${colorScheme}.png`);
    const box = await dialog.boundingBox();
    expect(box).toMatchObject({ x: 460, width: 520 });
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(box.height).toBeGreaterThanOrEqual(256);
    expect(box.height).toBeLessThanOrEqual(280);
    await expect(input).toHaveCSS("height", "32px");
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await dialog.boundingBox()).toMatchObject({ x: 16, width: 288 });
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth
    && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  for (const target of [input, confirm, cancel, control("Close")]) {
    await expect(target).toBeInViewport();
    expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await capture("A7-320.png");
});
