// Runs the T14 component with the exported dashboard styles and a test-only owner.
import console from "node:console";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

const rows = [
  { name: "db-1", status: "Unknown", action: "Stop", canStart: true },
  { name: "web-1", status: "Running", action: "Restart", canStart: true },
  { name: "train-3", status: "Running", action: "Snapshot", canStart: true },
];
const screenshots = process.env.T14_SCREENSHOTS;

function observed(index, state, message, detail, options = {}) {
  return {
    index, canView: options.canView ?? true,
    feedback: { state: "observed", message, detail, operation: {
      id: `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0${index}`, state,
      steps: options.steps ?? [], error: options.error,
    } },
  };
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/operation-toast.tsx", import.meta.url))],
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t14",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  openFixture: async ({ page, assets }, use) => {
    await use(async fixtureRows => {
      const writes = [];
      const views = [];
      const requests = [];
      await page.exposeFunction("startToastAction", index => { writes.push(index); });
      await page.exposeFunction("viewToastOperation", id => { views.push(id); });
      await page.addInitScript(values => { globalThis.toastRows = values; }, fixtureRows);
      await page.route("**/api/**", route => {
        requests.push(route.request().method());
        return route.abort();
      });
      await page.route("**/test-t14.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/test-t14/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Orbs</title>${assets.styles}<style>${assets.css}
          .t14-fixture-orbs { width: 100%; background: var(--surface); border-collapse: collapse; }
          .t14-fixture-orbs :is(th, td) { text-align: start; border: 1px solid var(--line); padding: .5rem; }
          .t14-fixture-orbs thead { background: var(--surface-muted); }
        </style><div id="fixture"></div><script defer src="/test-t14.js"></script>` }));
      await page.goto("/test-t14/");
      await expect(page.getByRole("heading", { name: "Orbs" })).toBeVisible();
      return { writes, views, requests };
    });
  },
});
test.use({ reducedMotion: "reduce" });

async function freezeClock(page) {
  const time = new Date("2026-12-29T00:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
}

async function capture(page, name, target = page) {
  if (!screenshots) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await target.screenshot({ path: join(screenshots, `T14-${name}.png`) });
}

async function renderedFonts(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const selector of [".toast-headline strong", ".operation-toast-details code"]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    console.log(`T14 rendered fonts for ${selector}: ${fonts.map(font => font.familyName).join(", ")}`);
  }
  await cdp.detach();
}

test("T14 follows observed progress, announces each outcome once, and expires success after six seconds", async ({ page, openFixture }) => {
  await freezeClock(page);
  const { writes, views, requests } = await openFixture([rows[1]]);
  const trigger = page.getByRole("button", { name: "Restart web-1" });
  const notices = page.getByRole("complementary", { name: "Notifications" });
  const card = notices.locator(".operation-toast");
  await page.evaluate(() => {
    globalThis.toastAnnouncements = [];
    const observer = new globalThis.MutationObserver(records => {
      for (const record of records) {
        const target = record.target.parentElement?.closest('[role="status"], [role="alert"]')
          ?? (record.target.nodeType === 1 && record.target.closest('[role="status"], [role="alert"]'));
        if (target?.textContent) globalThis.toastAnnouncements.push(target.textContent);
      }
    });
    observer.observe(globalThis.document.querySelector(".toasts"), { subtree: true, childList: true, characterData: true });
  });

  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toContainText("Restart requested for web-1");
  await page.clock.runFor(50);
  await expect(notices.getByRole("status")).toHaveText("Restart requested for web-1");
  await expect(trigger).toBeFocused();
  const pending = observed(0, "running", "Restart requested for web-1", "You can keep working.", { steps: [
    { seq: 3, name: "Wait for the guest", state: "running" },
    { seq: 2, name: "Restart the guest", state: "running" },
    { seq: 1, name: "Check the node", state: "done" },
  ] });
  await page.evaluate(result => globalThis.observeToastAction(result), pending);
  await expect(card.getByText(pending.feedback.operation.id)).toBeVisible();
  await expect(card).toContainText("1 of 3 steps complete");
  await expect(card).toContainText("Running step · Restart the guest");
  const view = card.getByRole("button", { name: "View operation" });
  await page.keyboard.press("Tab");
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  expect(views).toEqual([pending.feedback.operation.id]);

  const success = observed(0, "succeeded", pending.feedback.message, "Running again on hestia after 22 s.");
  await page.evaluate(result => globalThis.observeToastAction(result), success);
  await expect(card).toHaveAttribute("data-tone", "success");
  await expect(view).toBeFocused();
  await expect(notices.getByRole("status")).toBeEmpty();
  await page.clock.runFor(10000);
  await expect(notices.getByRole("status")).toHaveText(success.feedback.message);
  await page.evaluate(result => globalThis.observeToastAction(result), success);
  await trigger.focus();
  await page.clock.runFor(5999);
  await expect(card).toBeVisible();
  await page.clock.runFor(1);
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.toastAnnouncements)).toEqual([
    pending.feedback.message, success.feedback.message,
  ]);
  expect(writes).toEqual([0]);
  expect(requests).toEqual([]);
});

test("T14 keeps failures, follows per-action permissions, and renders the three-state stack", async ({ page, openFixture }) => {
  await freezeClock(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const alternateRows = [...rows, { name: "collector-new", status: "Stopped", action: "Start", canStart: false }];
  const { writes, views, requests } = await openFixture(alternateRows);
  const notices = page.getByRole("complementary", { name: "Notifications" });
  const failure = observed(0, "failed", "Couldn’t stop db-1", "forge-2 isn’t answering. Try again later.", {
    steps: [{ seq: 1, name: "Contact the node", state: "failed" }],
    error: { type: "about:blank", title: "Node unavailable", status: 503, code: "NODE_UNAVAILABLE", request_id: "req-forge-2" },
  });
  const success = observed(1, "succeeded", "web-1 restarted", "Running again on hestia after 22 s.");
  const pending = observed(2, "queued", "Snapshot of train-3 started", "You can keep working.", {
    steps: [{ seq: 1, name: "Reserve snapshot space", state: "pending" }],
  });
  const denied = page.getByRole("button", { name: "Start collector-new" });
  await expect(denied).toBeDisabled();
  await denied.press("Enter");
  await expect(notices).toBeHidden();
  for (const result of [failure, success, pending]) {
    const row = rows[result.index];
    await page.getByRole("button", { name: `${row.action} ${row.name}` }).press("Enter");
    await page.evaluate(result => globalThis.observeToastAction(result), result);
    await expect(notices.locator(".toast-headline").getByText(result.feedback.message, { exact: true })).toBeVisible();
  }
  await page.clock.runFor(50);

  const error = notices.locator('.operation-toast[data-tone="error"]');
  await expect(error.getByRole("alert")).toHaveText(failure.feedback.message);
  await expect(error).toContainText("Failed step · Contact the node");
  await expect(error).toContainText("Request ID req-forge-2");
  await expect(error).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await notices.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
  await capture(page, "light-1440");
  if (screenshots) await renderedFonts(page);
  await capture(page, "error", error);
  await capture(page, "success", notices.locator('[data-tone="success"]'));
  await capture(page, "pending", notices.locator('[data-tone="info"]'));

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(error).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark-1440");
  await page.setViewportSize({ width: 320, height: 780 });
  await expect.poll(() => notices.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBe(320);
  const bounds = await notices.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  const view = error.getByRole("button", { name: "View operation" });
  await view.focus();
  await notices.evaluate(el => { el.scrollTop = 0; });
  await capture(page, "dark-320");
  await capture(page, "dark-320-success", notices.locator('[data-tone="success"]'));
  await capture(page, "dark-320-pending", notices.locator('[data-tone="info"]'));

  await page.emulateMedia({ colorScheme: "light" });
  await expect(error).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await notices.evaluate(el => { el.scrollTop = 0; });
  await capture(page, "light-320");
  await capture(page, "light-320-success", notices.locator('[data-tone="success"]'));
  await capture(page, "light-320-pending", notices.locator('[data-tone="info"]'));
  await notices.evaluate(el => { el.scrollTop = 0; });

  await page.evaluate(result => globalThis.observeToastAction(result), { ...failure, canView: false });
  await expect(view).toBeDisabled();
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(error.getByRole("alert")).toHaveText(failure.feedback.message);
  await page.clock.runFor(60000);
  await expect(error).toBeVisible();
  const dismiss = error.getByRole("button", { name: /Dismiss notification/ });
  await dismiss.focus();
  await page.keyboard.press("Enter");
  await expect(error).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop db-1" })).toBeFocused();

  await page.reload();
  await expect(error).toContainText("req-forge-2");
  await expect(view).toBeDisabled();
  await expect(notices.locator('[data-tone="info"]')).toContainText(pending.feedback.operation.id);
  expect(writes).toEqual([0, 1, 2]);
  expect(views).toEqual([]);
  expect(requests).toEqual([]);
});
