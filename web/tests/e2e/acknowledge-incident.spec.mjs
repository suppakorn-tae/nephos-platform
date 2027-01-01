// Exercises U40-O25 through the incident owner's entry action using the static export styles.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-o25/";
const exportRoot = new URL("../../out/", import.meta.url);
const backup = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", kind: "backup_failed",
  message: "Backup failed: destination full", status: "open", severity: "warning",
  raised_at: "2026-12-18T06:51:00Z", policy: { id: "backup-policy", name: "Backup failed" },
};
const member = { project: "project-training", projectName: "Training", incident: backup, canAcknowledge: true };
const alternate = {
  ...member, project: "project-archive", projectName: "Archive",
  incident: { ...backup, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", kind: "node_down",
    message: "archive-node-7 stopped reporting heartbeats", policy: null, raised_at: "2026-12-19T04:10:00Z" },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("index.html", exportRoot), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/acknowledge-incident.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o25",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split(".").at(-1), file.text]));
});

async function mount(page, data, respond = () => ({
  incident: { ...data.incident, status: "acknowledged" },
})) {
  const intents = [];
  const requests = [];
  await page.exposeFunction("submitAcknowledgement", target => {
    intents.push(target);
    return respond();
  });
  await page.route("**/*", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === fixturePath) {
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>O25 fixture</title>${styles}<link rel="stylesheet" href="${fixturePath}fixture.css"></head>
        <body><div id="fixture"></div>
        <script>globalThis.o25Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
        <script src="${fixturePath}fixture.js"></script></body></html>` });
    }
    if (pathname === `${fixturePath}fixture.js`) return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === `${fixturePath}fixture.css`) return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname.startsWith("/_next/") || pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: fileURLToPath(new URL(pathname.slice(1), exportRoot)) });
    }
    return route.abort();
  });
  await page.goto(fixturePath);
  const heading = page.getByRole("heading", { name: data.incident.message });
  await expect(heading).toBeVisible();
  return { heading, intents, requests,
    entry: button(page.getByRole("region", { name: "Incident", exact: true }), "Acknowledge"),
    dialog: page.getByRole("alertdialog"),
  };
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });

test("O25 matches the confirmation layout in both themes, fits at 320 px and cancels without writing", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { entry, dialog, intents, requests } = await mount(page, member);
  await expect(dialog).toBeHidden();
  await entry.press("Enter");
  await expect(dialog).toHaveAccessibleName("Acknowledge the failed backup?");
  await expect(dialog).toHaveAccessibleDescription(
    "This records that you are investigating. The backup still needs attention. Open Backups to review the failure.",
  );
  const cancel = button(dialog, "Cancel");
  const confirm = button(dialog, "Acknowledge");
  const close = button(dialog, "Close");
  await expect(cancel).toBeFocused();
  await expect(confirm).toHaveAttribute("data-variant", "primary");
  await expect(page.locator(".confirm-overlay")).toBeVisible();
  await page.evaluate(() => globalThis.document.fonts.ready);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".acknowledge-incident-dialog h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont)).toBe(true);
  await cdp.detach();

  for (const [colorScheme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
    await page.emulateMedia({ colorScheme });
    await expect(dialog).toHaveCSS("background-color", surface);
    const box = await dialog.boundingBox();
    expect(box).toMatchObject({ x: 460, width: 520 });
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(box.height).toBeGreaterThanOrEqual(175);
    expect(box.height).toBeLessThanOrEqual(195);
    await page.screenshot({ path: testInfo.outputPath(`O25-${colorScheme}.png`) });
  }
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(entry).toBeFocused();

  await page.setViewportSize({ width: 320, height: 640 });
  await entry.press("Enter");
  expect(await dialog.boundingBox()).toMatchObject({ x: 16, width: 288 });
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth
    && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  for (const control of [close, cancel, confirm]) {
    await expect(control).toBeInViewport();
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: testInfo.outputPath("O25-320.png") });
  await cancel.press("Enter");
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await close.press("Enter");
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(entry).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(intents).toEqual([]);
  expect(requests).toEqual([]);
});

test("O25 keeps the selected incident on rejection and retries only on confirmation", async ({ page }) => {
  const reply = Promise.withResolvers();
  const target = { project: alternate.project, incident: alternate.incident.id };
  let attempts = 0;
  const { heading, entry, dialog, intents, requests } = await mount(page, alternate, () => {
    attempts += 1;
    return attempts === 1 ? reply.promise : { incident: { ...alternate.incident, status: "acknowledged" } };
  });
  await entry.press("Enter");
  await expect(dialog).toHaveAccessibleName("Acknowledge this incident?");
  await expect(dialog).toHaveAccessibleDescription(/archive-node-7 stopped reporting heartbeats/);
  const confirm = button(dialog, "Acknowledge");
  await confirm.press("Enter");
  const pending = button(dialog, "Acknowledging…");
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await pending.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(intents).toEqual([target]);

  reply.resolve({ failure: "Acknowledgement unavailable. Try again." });
  await expect(dialog.getByRole("alert")).toHaveText("Acknowledgement unavailable. Try again.");
  await expect(dialog).toHaveAccessibleDescription(/archive-node-7 stopped reporting heartbeats/);
  await confirm.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByText("acknowledged", { exact: true })).toBeVisible();
  await expect(heading).toBeFocused();
  expect(intents).toEqual([target, target]);
  expect(requests).toEqual([]);
});

test("O25 disables confirmation after permission is lost", async ({ page }) => {
  const { heading, entry, dialog, intents } = await mount(page, alternate, () => ({
    failure: "You no longer have permission to acknowledge this incident.", canAcknowledge: false,
  }));
  await entry.press("Enter");
  const confirm = button(dialog, "Acknowledge");
  await confirm.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("no longer have permission");
  await expect(confirm).toBeDisabled();
  await confirm.press("Enter");
  expect(intents).toHaveLength(1);
  await button(dialog, "Cancel").press("Enter");
  await expect(entry).toHaveCount(0);
  await expect(heading).toBeFocused();
  await page.reload();
  await expect(dialog).toBeHidden();
  expect(intents).toHaveLength(1);
});

for (const [state, data] of [
  ["viewer", { ...alternate, canAcknowledge: false }],
  ["resolved incident", { ...alternate, incident: { ...alternate.incident, status: "resolved" } }],
]) {
  test(`O25 has no entry for a ${state}`, async ({ page }) => {
    const { entry, dialog, intents, requests } = await mount(page, data);
    await expect(entry).toHaveCount(0);
    await expect(dialog).toBeHidden();
    expect(intents).toEqual([]);
    expect(requests).toEqual([]);
  });
}
