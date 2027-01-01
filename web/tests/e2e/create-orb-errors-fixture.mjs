// Shared fixture for the C9 refusal state.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const size = (id, millivcpu, ram_mib) => ({ id, series: "n1", name: id, full_name: `n1.${id}`, millivcpu, ram_mib });
const sizes = [size("small", 1000, 1024), size("medium", 2000, 4096), size("large", 4000, 8192)];
const fitsOn = [
  { sizeId: "small", nodes: [ref("forge-1"), ref("atlas"), ref("west")] },
  { sizeId: "medium", nodes: [ref("forge-1"), ref("atlas")] },
  { sizeId: "large", nodes: [ref("forge-1"), ref("atlas")] },
];
const candidates = [
  { node: ref("forge-1"), up: true, fits: true },
  { node: ref("atlas"), up: true, fits: true },
  { node: ref("forge-2"), up: false, fits: false, reason: "Node down" },
];
const baseBody = {
  name: "orb-20260731-1950", image_id: "img-ubuntu-2404",
  size: { millivcpu: 8000, ram_mib: 49152 }, root_disk_gib: 20,
};
const draft = { sizeId: "custom", customVcpu: "8", customRamGiB: "48", placement: "node", nodeId: "forge-2" };
const problems = [
  { field: "/size/ram_mib", code: "QUOTA_EXCEEDED", message: "ml would use 70 of its 64 GiB.",
    limit: 64, requested: 70, used: 64 },
  { field: "/node_id", code: "NO_CAPACITY",
    message: "forge-2 is down, so nothing can start there. atlas has room for 48 GiB." },
];
const quotaAfter = [
  { resource: "millivcpu", used: 20000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 71680, cap: 65536, source: "project" },
  { resource: "public_ip", used: 4, cap: 5, source: "project" },
];
export const reference = {
  project: ref("project-ml", "ml"), sizes, fitsOn, candidates, draft, baseBody, problems, quotaAfter,
  summary: {
    name: "orb-20260731-1950", image: "Ubuntu 24.04", size: "Custom · 8 vCPU · 48 GiB",
    rootDisk: "20 GiB · linked clone", network: "default / default-a", publicIp: "On · home-lan",
    sshKeys: "laptop, desktop", consolePassword: "Not set", node: "forge-2",
  },
  canCreate: true,
};

const path = "/test-create-orb-errors/";
let assets;

export async function buildErrorsFixture() {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-orb-errors.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c9",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
}

export async function mountErrors(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Create Orb</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c9Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

export { ref };
