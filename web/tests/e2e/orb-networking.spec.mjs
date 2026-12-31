// Exercises C22 with the shared shell, keyboard entry, and compiled dashboard styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-c22/";
let assets;

const shellStyles = `
  .c22-fixture { padding: .625rem var(--gutter) 1.5rem; }
  .c22-fixture-breadcrumb { color: var(--muted); font-size: var(--type-helper); }
  .c22-fixture-heading, .c22-fixture-inline, .c22-fixture nav { display: flex; align-items: center; gap: .5rem; }
  .c22-fixture-heading { justify-content: space-between; min-height: 2.5rem; }
  .c22-fixture h1 { margin: 0; font-size: var(--type-page-title); line-height: var(--leading-page-title); }
  .c22-fixture-heading [aria-hidden="true"] > span {
    display: flex; align-items: center; gap: .5rem; padding: .3125rem .625rem;
    border: 1px solid var(--control-border); border-radius: var(--control-radius); background: var(--surface);
  }
  .c22-fixture nav { border-bottom: 1px solid var(--line); margin: .375rem 0 var(--panel-gap); gap: 0; }
  .c22-fixture nav > * { padding: .625rem .875rem; }
  .c22-fixture nav .dashboard-button { border: 0; border-radius: 0; background: transparent; font-weight: 400; }
  .c22-fixture nav .dashboard-button[aria-current="page"] {
    color: var(--accent-text); box-shadow: inset 0 -2px var(--accent); font-weight: var(--weight-semibold);
  }
  @media (width < 48rem) { .c22-fixture nav .dashboard-button { min-height: var(--target-size); } }
`;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-networking.tsx")],
    bundle: true, jsx: "automatic", outdir: "/fixture-c22", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text + shellStyles,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

const entry = page => page.getByRole("button", { name: "Networking", exact: true });
const panel = page => page.getByRole("region", { name: "Networking", exact: true });
const edit = page => panel(page).getByRole("button", { name: "Edit security groups" });
const add = page => panel(page).getByRole("button", { name: "Add record" });

async function open(page, query = "") {
  await page.route("**/test-c22/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-c22/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C22 Networking fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
  await expect(panel(page)).toHaveCount(0);
  await entry(page).press("Enter");
  await expect(panel(page)).toBeVisible();
}

test("C22 mounts from the Orb's Networking action, delegates scoped intent, and survives reload", async ({ page }) => {
  const events = [];
  const requests = [];
  await page.exposeFunction("observeNetworking", event => events.push(event));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await open(page);
  await expect(entry(page)).toBeFocused();
  await expect(entry(page)).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Tab");
  await expect(edit(page)).toBeFocused();
  await expect(edit(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await panel(page).getByRole("button", { name: "default / default-a" }).press("Enter");
  await panel(page).getByRole("button", { name: "Security groups", exact: true }).press("Enter");
  await add(page).press("Enter");
  await expect.poll(() => events).toEqual([
    { action: "edit-security-groups", target: { projectId: "project-ml", orbId: "orb-dev", interfaceId: "nic-dev" } },
    { action: "open-subnet", target: { projectId: "project-ml", vpcId: "vpc-default", subnetId: "subnet-default-a" } },
    { action: "open-security-groups", target: { projectId: "project-ml", vpcId: "vpc-default" } },
    { action: "add-record", target: { projectId: "project-ml", vpcId: "vpc-default" } },
  ]);
  await page.reload();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("table", { name: "DNS names" }).getByRole("row")).toHaveCount(3);
  const details = page.getByRole("button", { name: "Details", exact: true });
  await details.press("Enter");
  await expect(details).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  expect(events).toHaveLength(4);
  expect(requests).toEqual([]);
});

test("C22 follows different scoped data and separate capabilities, with a recoverable read failure", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeNetworking", event => events.push(event));
  await open(page, "?alternate&failure");
  await expect(edit(page)).toHaveCount(0);
  await expect(add(page)).toBeVisible();
  await expect(panel(page).getByRole("table", { name: "Virtual network interface (vNIC)" })).toContainText("192.0.2.40");
  await expect(panel(page).getByRole("region", { name: "Network attachments" }).getByRole("listitem")).toHaveText([
    "Orbedge-proxy", "Virtual interfaceens18", "Subnetedge-ingress", "VPCedge-net",
  ]);
  await expect(panel(page).getByRole("region", { name: "Network attachments" })).toContainText("proxy-ingress apply to ens18");
  await expect(panel(page).getByRole("alert")).toContainText("c22-read-test");
  await panel(page).getByRole("button", { name: "Retry DNS names" }).press("Enter");
  await expect(panel(page).getByRole("table", { name: "DNS names" })).toContainText("2001:db8::40");
  await expect(panel(page).getByRole("cell", { name: "Manual" })).toBeVisible();
  await add(page).press("Enter");
  await expect.poll(() => events).toEqual([
    { action: "retry" },
    { action: "add-record", target: { projectId: "project-edge", vpcId: "vpc-edge" } },
  ]);

  await page.goto(fixturePath + "?viewer#networking");
  await expect(panel(page).getByRole("table", { name: "DNS names" })).toBeVisible();
  await expect(add(page)).toHaveCount(0);
  await expect(edit(page)).toHaveCount(0);
  await page.goto(fixturePath + "?no-interface#networking");
  await expect(panel(page).getByText("Virtual network interface unavailable.")).toBeVisible();
  await expect(panel(page).getByRole("region", { name: "Network attachments" })).toHaveCount(0);
  await expect(add(page)).toHaveCount(0);
});

for (const [width, height, scheme, filename] of [
  [1440, 900, "light", "C22-light.png"],
  [1440, 900, "dark", "C22-dark.png"],
  [320, 800, "light", "C22-320px.png"],
  [390, 844, "dark"],
  [768, 900, "light"],
  [1024, 900, "dark"],
]) {
  test(`C22 lays out the interface, DNS names and attachment path at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await open(page, width < 400 ? "?alternate" : "");
    await expect(add(page)).toBeVisible();
    const groups = panel(page).getByRole("region", { name: "Virtual network interface (vNIC)" });
    const dns = panel(page).getByRole("region", { name: /^DNS names/ });
    const attachments = panel(page).getByRole("region", { name: "Network attachments" });
    const interfaceBox = await groups.boundingBox();
    const dnsBox = await dns.boundingBox();
    const attachmentBox = await attachments.boundingBox();
    expect(dnsBox.y - interfaceBox.y - interfaceBox.height).toBe(16);
    expect(attachmentBox.y - dnsBox.y - dnsBox.height).toBe(16);
    await expect(attachments.getByRole("listitem")).toHaveCount(4);
    const [orb, nic] = await attachments.getByRole("listitem").all();
    const orbBox = await orb.boundingBox();
    const nicBox = await nic.boundingBox();
    if (width < 768) {
      expect(nicBox.x).toBe(orbBox.x);
      expect(nicBox.y).toBeGreaterThan(orbBox.y);
      await expect(dns.getByRole("rowheader", { name: "proxy-with-a-long-name.edge-net" })).toBeVisible();
    } else {
      expect(nicBox.y).toBe(orbBox.y);
      expect(nicBox.x).toBeGreaterThan(orbBox.x);
    }
    if (width === 1440) {
      expect(interfaceBox.x).toBe(80);
      expect(interfaceBox.width).toBe(1336);
      expect(Math.abs(interfaceBox.y - 185)).toBeLessThanOrEqual(6);
      expect(Math.abs(dnsBox.y - 329)).toBeLessThanOrEqual(6);
      expect(Math.abs(attachmentBox.y - 513)).toBeLessThanOrEqual(6);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await groups.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");

    if (filename) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      try {
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".orb-network-panel h2", "Inter"], [".orb-network-panel td code", "IBM Plex Mono"]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
        }
      } finally {
        await session.detach();
      }
      if (env.U27_C22_SCREENSHOTS) {
        await mkdir(env.U27_C22_SCREENSHOTS, { recursive: true });
        await entry(page).blur();
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(env.U27_C22_SCREENSHOTS, filename), fullPage: width === 320 });
      }
    }
  });
}
