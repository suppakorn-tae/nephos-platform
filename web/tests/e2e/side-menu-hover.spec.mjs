// Exercises T2 through the shared rail with fixture data and the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

const owner = {
  service: { label: "Orb", icon: "orbs", plural: "Orbs" },
  project: "ml · Model training",
  initials: "TK",
  canPin: true,
  items: [
    { id: "orbs", label: "Orbs", icon: "resources", group: "Compute", href: "#orbs", current: "page" },
    { id: "images", label: "Images", icon: "images", group: "Compute", href: "#images" },
    { id: "devices", label: "Devices", icon: "devices", group: "Compute", href: "#devices" },
    { id: "admin", label: "Administration", icon: "admin", group: "Administration", href: "#admin" },
  ],
  resources: [
    ["dev-1", "Running", "Ubuntu 24.04", "n1.medium · 2 vCPU · 4 GiB", "10.0.1.21", "10.10.40.121", "forge-1", "2 Dec 2026"],
    ["train-3", "Running", "Ubuntu 24.04", "n1.large · 4 vCPU · 8 GiB", "10.0.1.30", "10.10.40.130", "forge-2", "28 Nov 2026"],
    ["db-1", "Unknown", "Debian 13", "n1.medium · 2 vCPU · 4 GiB", "10.0.1.12", "—", "forge-2", "20 Nov 2026"],
    ["web-1", "Running", "Rocky Linux 10", "n1.small · 1 vCPU · 2 GiB", "10.0.1.13", "10.10.40.113", "hestia", "18 Nov 2026"],
    ["scratch-2", "Stopped", "Alpine 3.22", "n1.small · 1 vCPU · 2 GiB", "10.0.1.40", "—", "forge-1", "14 Nov 2026"],
    ["ci-runner", "Failed", "custom", "6 vCPU · 12 GiB", "—", "—", "—", "10 Nov 2026"],
  ].map(([name, status, image, size, privateIp, publicIp, node, created]) =>
    ({ name, status, image, size, privateIp, publicIp, node, created })),
};

const viewer = {
  service: { label: "Volume", icon: "volumes", plural: "Volumes" },
  project: "ops · Archive maintenance",
  initials: "ML",
  canPin: false,
  items: [
    { id: "volumes", label: "Volumes", icon: "resources", group: "Storage", href: "#volumes", current: "page" },
    { id: "snapshots", label: "Snapshots", icon: "images", group: "Storage", href: "#snapshots" },
    { id: "admin", label: "Administration", icon: "admin", group: "Administration", href: null },
  ],
  resources: [{ ...owner.resources[0], name: "archive-primary", privateIp: "10.2.5.8" }],
};

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      stdin: {
        contents: `
          import { createRoot } from "react-dom/client";
          import { SideMenuFixture } from "../fixtures/side-menu-hover";
          createRoot(document.getElementById("fixture")).render(
            <SideMenuFixture data={globalThis.t2Data}
              onOpenChange={open => globalThis.t2Events.push(open ? "open" : "close")}
              onPin={() => globalThis.t2Events.push("pin")}
              onActivate={(id, href) => globalThis.t2Events.push({ id, href })} />
          );
        `,
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        loader: "tsx",
      },
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t2",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  mount: async ({ page, assets }, use) => {
    await use(async data => {
      const requests = [];
      page.on("request", request => {
        if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
          requests.push(`${request.method()} ${request.url()}`);
        }
      });
      await page.addInitScript(values => {
        globalThis.t2Data = values;
        globalThis.t2Events = [];
      }, data);
      await page.route("**/fixture-t2.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/fixture-t2/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Service navigation</title>${assets.styles}<style>${assets.css}
          .t2-fixture-services, .t2-fixture .button-label { display: inline-flex; align-items: center; gap: .5rem; }
          .t2-fixture-project, .t2-fixture-search {
            background: var(--header-control); color: var(--header-text); padding: .5rem;
            border: 0; border-radius: var(--control-radius);
          }
          .t2-fixture-search { box-sizing: border-box; width: min(30rem, 100%); }
          .t2-fixture-search::placeholder { color: var(--header-text); }
          .t2-fixture-account {
            display: grid; place-items: center; border-radius: 50%; inline-size: 1.75rem; block-size: 1.75rem;
            background: var(--accent); color: var(--surface);
          }
          .t2-fixture p { margin-block-end: .75rem; }
          .t2-fixture-panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--panel-radius); }
          .t2-fixture-actions, .t2-fixture-filters { display: flex; flex-wrap: wrap; gap: .5rem; padding: .375rem 1rem; }
          .t2-fixture-actions { justify-content: flex-end; padding-block-start: .75rem; }
          .t2-fixture-filters input { inline-size: min(26rem, 100%); }
          .t2-fixture-panel .dashboard-button { min-block-size: var(--control-height); padding-block: .25rem; }
          .t2-fixture-table { overflow: auto; }
          .t2-fixture table { width: 100%; border-collapse: collapse; white-space: nowrap; }
          .t2-fixture :is(th, td) {
            box-sizing: border-box; padding: .25rem .75rem; height: var(--row-height);
            text-align: start; border-block-start: 1px solid var(--line);
          }
          .t2-fixture th { background: var(--surface-muted); height: calc(var(--row-height) - .25rem); }
          .t2-fixture th:first-child { min-inline-size: 12rem; }
          .t2-fixture footer { padding: .75rem 1rem; text-align: end; border-block-start: 1px solid var(--line); }
          @media (width < 48rem) {
            .app-shell-bar :is([data-slot="project"], [data-slot="cluster"], [data-slot="notifications"], [data-slot="help"]) { display: none; }
          }
        </style><div id="fixture"></div><script defer src="/fixture-t2.js"></script>` }));
      await page.goto("/fixture-t2/");
      const rail = page.getByRole("navigation", { name: "Service navigation" });
      const trigger = rail.getByRole("button", { name: `${data.service.label} side menu` });
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      return { rail, trigger, requests };
    });
  },
});

const eventsOf = page => page.evaluate(() => globalThis.t2Events);

async function capture(page, filename) {
  if (process.env.T2_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.T2_SCREENSHOTS, filename), animations: "disabled" });
  }
}

async function expectNoOverflow(page, width) {
  expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(width);
}

test.use({ reducedMotion: "reduce" });

for (const [theme, width, surface] of [
  ["light", 1440, "rgb(255, 255, 255)"],
  ["dark", 1440, "rgb(28, 30, 33)"],
  ["light", 1024, "rgb(255, 255, 255)"],
  ["dark", 768, "rgb(28, 30, 33)"],
]) {
  test(`T2 opens over the page on hover at ${width}px in ${theme}`, async ({ page, mount }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const { rail, trigger, requests } = await mount(owner);
    const images = rail.getByRole("link", { name: "Images" });
    const search = page.getByRole("textbox", { name: "Search resources, services and docs" });
    const main = page.getByRole("main");
    const original = await main.boundingBox();

    await expect(rail).toHaveCSS("width", "56px");
    await search.focus();
    await trigger.hover();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await images.hover();
    await expect(search).toBeFocused();
    await expect(rail).toHaveCSS("width", "248px");
    await expect(rail).toHaveCSS("background-color", surface);
    expect(await main.boundingBox()).toEqual(original);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    await expect(rail.getByRole("link", { name: "Orbs" })).toHaveAttribute("aria-current", "page");
    await expect(images.getByText("Images", { exact: true })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Devices" })).toBeVisible();
    const admin = await rail.getByRole("link", { name: "Administration" }).boundingBox();
    expect(admin.y + admin.height).toBe(892);
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    await expect(pin).toBeEnabled();
    await expectNoOverflow(page, width);

    if (width === 1440) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      for (const [selector, familyName] of [
        [".nav-rail-control .nav-rail-text", "Inter Variable"],
        [".t2-fixture code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
      }
      await devtools.detach();
      await search.blur();
      await capture(page, `T2-${theme}-1440.png`);
      await search.focus();
    }

    await page.mouse.move(width - 20, 130);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
    await expect(pin).toHaveCount(0);
    expect(await eventsOf(page)).toEqual(["open", "close"]);

    await trigger.hover();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
    await page.mouse.move(width - 20, 130);

    await trigger.hover();
    await pin.click();
    expect(await eventsOf(page)).toEqual(["open", "close", "open", "close", "open", "pin"]);
    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(rail).toHaveCSS("width", "56px");
    expect(await eventsOf(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("keyboard opens the same controls, exits the rail in tab order and restores focus on Escape", async ({ page, mount }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { rail, trigger, requests } = await mount(viewer);
  const pin = rail.getByRole("button", { name: "Keep menu open" });
  const snapshots = rail.getByRole("link", { name: "Snapshots" });
  const admin = rail.getByRole("button", { name: "Administration" });
  await page.getByRole("textbox", { name: "Search resources, services and docs" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(pin).toBeDisabled();
  await expect(rail.getByRole("link", { name: "Volumes" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Orbs" })).toHaveCount(0);

  await page.keyboard.press("Tab");
  await expect(pin).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await eventsOf(page)).toEqual(["open"]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Space");
  for (const control of [pin, rail.getByRole("link", { name: "Volumes" }), snapshots, admin]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await expect(admin).toHaveAccessibleDescription("Unavailable");
  await expect(admin.getByText("Unavailable")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(await eventsOf(page)).toEqual(["open", "close", "open"]);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Refresh" })).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.press("Enter");
  await snapshots.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(await eventsOf(page)).toEqual(["open", "close", "open", "close", "open",
    { id: "snapshots", href: "#snapshots" }, "close"]);
  expect(requests).toEqual([]);
});

test.describe("phone navigation", () => {
  test.use({ hasTouch: true });
  for (const [theme, width] of [["light", 390], ["dark", 320]]) {
    test(`opens on demand at ${width}px in ${theme}`, async ({ page, mount }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: theme });
      const { rail, trigger, requests } = await mount(owner);
      const images = rail.getByRole("link", { name: "Images" });
      await trigger.hover();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(images).toHaveCount(0);

      await trigger.tap();
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      await expect(images).toBeVisible();
      expect((await images.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await expectNoOverflow(page, width);
      if (width === 320) await capture(page, "T2-dark-320.png");

      await images.focus();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(images).toHaveCount(0);
      expect(await eventsOf(page)).toEqual(["open", "close"]);
      expect(requests).toEqual([]);
    });
  }
});
