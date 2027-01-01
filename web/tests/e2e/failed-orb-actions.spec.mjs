// Exercises C52 in the shared Orbs list and follows the View failure intent into C31.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c52/";
const fixture = "orbs-populated";
const ref = name => ({ id: name, name });
const rows = [
  ["dev-1", "running", "Ubuntu 24.04", "n1.medium", 2, 4, "forge-1", "12-02", 21, 121],
  ["train-3", "running", "Ubuntu 24.04", "n1.large", 4, 8, "forge-1", "11-28", 30, 130],
  ["db-1", "unknown", "Debian 13", "n1.large", 4, 8, "forge-2", "11-20", 12],
  ["web-1", "running", "Rocky Linux 10", "n1.small", 1, 1, "hestia", "11-18", 13, 113],
  ["scratch-2", "stopped", "Alpine 3.22", "n1.small", 1, 1, "hestia", "11-14", 40],
  ["ci-runner", "failed", "Ubuntu 24.04", null, 6, 12, null, "11-10"],
].map(([name, state, image, size, cpu, ram, node, date, privateIp, publicIp]) => ({
  id: name, name, state, image: ref(image), size: size ? ref(size) : null, millivcpu: cpu * 1000,
  ram_mib: ram * 1024, home_node: ref(node ?? "—"), created_at: `2026-${date}T12:00:00Z`,
  interface: privateIp ? {
    private_ip: `10.0.1.${privateIp}`, public_ip: publicIp ? { address: `10.10.40.${publicIp}` } : null,
  } : null,
}));
const failed = rows.at(-1);
const project = "project-ml";
const commands = ["getOrb", "retryOrb", "deleteOrb"];
const reference = {
  projectName: "ml", member: true,
  request: { project, page_size: 25 },
  page: { items: rows, total_size: rows.length },
  nodes: ["forge-1", "forge-2", "hestia"].map(ref),
  allowedByOrb: {
    "dev-1": ["console", "stopOrb", "restartOrb"], "train-3": ["console", "stopOrb", "restartOrb"],
    "db-1": ["details"], "web-1": ["console", "stopOrb", "restartOrb"],
    "scratch-2": ["startOrb", "delete"], "ci-runner": ["startOrb", "stopOrb", "restartOrb"],
  },
  failedActionsByOrb: { [failed.id]: commands },
  failureDetails: {
    [failed.id]: { ...failed, project_id: project, state_message: "No node had 12 GiB of RAM free." },
  },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(`../fixtures/${fixture}.tsx`, import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c52-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C52 Failed Orb actions</title>
      ${styles}<link rel="stylesheet" href="${path}${fixture}.css">
      <div id="fixture"></div><script>globalThis.c1Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}${fixture}.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) {
      return route.fulfill({ contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset] });
    }
    return route.continue();
  });
  await page.goto(path);
  await enterOrbs(page);
  return requests;
}

async function enterOrbs(page) {
  const entry = page.viewportSize().width < 768
    ? page.getByRole("button", { name: "Open Orbs" })
    : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
}

const rowFor = (page, orb) => page.getByRole("row").filter({ has: page.getByRole("button", { name: orb.name, exact: true }) });
const intents = page => page.evaluate(() => globalThis.c1Intents.filter(([kind]) => kind === "failed-action"));

for (const [name, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320", 320, "light"]]) {
  test(`C52 displays and hands off the failed row actions (${name})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const row = rowFor(page, failed);
    const actions = row.getByRole("cell").last().getByRole("button");
    const [view, retry, remove] = [actions.nth(0), actions.nth(1), actions.nth(2)];
    await expect(row.getByText("Failed", { exact: true })).toBeVisible();
    await expect(actions).toHaveCount(3);
    await expect(view).toHaveAccessibleName("View failure ci-runner");
    await expect(retry).toHaveAccessibleName("Retry ci-runner");
    await expect(remove).toHaveAccessibleName("Delete Orb ci-runner");
    await expect(remove).toHaveCSS("color", colorScheme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");
    await expect(page.getByRole("region", { name: "Orb results" }))
      .toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await intents(page)).toEqual([]);

    await row.getByRole("button", { name: failed.name, exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(view).toBeFocused();
    await expect(view).toHaveCSS("outline-style", "solid");
    const hint = await view.evaluate(button => globalThis.getComputedStyle(button, "::after").content);
    expect(hint).toBe('"View failure"');
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const boxes = await Promise.all((await actions.all()).map(action => action.boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(width === 320 ? 44 : 32);
      expect(box.y).toBe(boxes[0].y);
      if (index > 0) expect(box.x).toBeGreaterThanOrEqual(boxes[index - 1].x + boxes[index - 1].width);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`C52-${name}.png`) });
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [
        [".orbs-column-name .orbs-name .button-label", "Inter Variable"],
        [".orbs-column-privateIp code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    await row.getByRole("checkbox").check();
    await view.press("Enter");
    const failure = page.getByRole("region", { name: failed.name });
    await expect(failure.getByRole("heading", { name: failed.name })).toBeFocused();
    await expect(failure.getByRole("alert")).toContainText("No node had 12 GiB of RAM free.");
    await failure.getByRole("button", { name: "Orbs", exact: true }).press("Enter");
    await expect(view).toBeFocused();
    await expect(row.getByRole("checkbox")).toBeChecked();

    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(remove).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await intents(page)).toEqual(commands.map(operation =>
      ["failed-action", { operation, project, orb: failed.id }]));

    await page.reload();
    await enterOrbs(page);
    await expect(view).toBeVisible();
    await expect(failure).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C52 respects permissions and ignores failed-action configuration for other states", async ({ page }) => {
  const viewerProject = "project-art";
  const other = { ...failed, id: "orb-render", name: "render-worker" };
  const denied = { ...failed, id: "orb-denied", name: "blocked-worker" };
  const running = rows[0];
  const stopped = rows[4];
  const requests = await mount(page, {
    ...reference, projectName: "Art", member: false, request: { project: viewerProject },
    page: { items: [other, denied, running, stopped], total_size: 4 },
    allowedByOrb: {
      [denied.id]: ["delete"], [running.id]: ["stopOrb", "restartOrb"], [stopped.id]: ["startOrb"],
    },
    failedActionsByOrb: {
      [other.id]: ["getOrb"], [denied.id]: [], [running.id]: commands, [stopped.id]: commands,
    },
    failureDetails: {
      [other.id]: { ...other, project_id: viewerProject, state_message: "Image clone is unavailable." },
    },
  });
  const hasFailedAction = page.getByRole("button", { name: /^(View failure|Retry|Delete Orb) / });
  await expect(hasFailedAction).toHaveCount(1);
  await expect(rowFor(page, denied).getByRole("button")).toHaveCount(1);
  await expect(rowFor(page, running).getByRole("button", { name: "Stop dev-1" })).toBeVisible();
  await expect(rowFor(page, stopped).getByRole("button", { name: "Start scratch-2" })).toBeVisible();
  await hasFailedAction.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Image clone is unavailable.");
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeDisabled();
  expect(await intents(page)).toEqual([
    ["failed-action", { operation: "getOrb", project: viewerProject, orb: other.id }],
  ]);
  expect(requests).toEqual([]);
});
