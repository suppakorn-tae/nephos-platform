// Serves the shared shell and synthetic service navigation for T2–T4.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

export const owner = {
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

export const viewer = {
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

export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      stdin: {
        contents: `
          import { createRoot } from "react-dom/client";
          import { SideMenuFixture } from "./side-menu-hover";
          createRoot(document.getElementById("fixture")).render(
            <SideMenuFixture data={globalThis.t2Data} pinHint={globalThis.pinHint}
              initialPinned={globalThis.initialPinned}
              onOpenChange={open => globalThis.t2Events.push(open ? "open" : "close")}
              onPin={() => globalThis.t2Events.push("pin")}
              onPinnedChange={pinned => globalThis.t2Events.push({ pinned })}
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
    await use(async (data, { pinHint = false, initialPinned } = {}) => {
      const requests = [];
      page.on("request", request => {
        if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
          requests.push(`${request.method()} ${request.url()}`);
        }
      });
      await page.addInitScript(({ data, pinHint, initialPinned }) => {
        globalThis.t2Data = data;
        globalThis.pinHint = pinHint;
        globalThis.initialPinned = initialPinned;
        globalThis.t2Events = [];
      }, { data, pinHint, initialPinned });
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
      await expect(trigger).toHaveAttribute("aria-expanded", String(initialPinned ?? false));
      return { rail, trigger, requests };
    });
  },
});

export const eventsOf = page => page.evaluate(() => globalThis.t2Events);

export async function expectRenderedFonts(page, samples) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  try {
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    for (const [selector, familyName] of samples) {
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
    }
  } finally {
    await devtools.detach();
  }
}
