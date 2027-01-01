// Shared fixture for both states of the Advanced step.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const candidates = [
  { node: ref("node-forge", "forge-1"), up: true, fits: true },
  { node: ref("node-atlas", "atlas"), up: true, fits: true },
  { node: ref("node-west", "west"), up: false, fits: false, reason: "Too little RAM" },
];
const devices = [
  { id: "dev-a100", node: ref("node-forge", "forge-1"), pci_address: "0000:41:00.0", vendor_id: "10de",
    description: "NVIDIA A100 80GB", class: "GPU", state: "assignable", node_up: true },
  { id: "dev-amd", node: ref("node-atlas", "atlas"), pci_address: "0000:03:00.0", vendor_id: "1022",
    description: "AMD EPYC", class: null, state: "assignable", node_up: true },
];
const recipes = [
  { id: "rec-docker", name: "docker", title: "Docker", versions: ["27.3", "27.2", "26.1"],
    offered_versions: ["27.3", "27.2", "26.1"] },
  { id: "rec-python", name: "python", title: "Python", versions: ["3.13", "3.12"],
    offered_versions: ["3.13", "3.12"] },
  { id: "rec-node", name: "node", title: "Node.js via nvm", versions: ["22", "20"],
    offered_versions: ["22", "20"] },
  { id: "rec-rust", name: "rust", title: "Rust", versions: ["1.90", "1.89"], offered_versions: ["1.90"] },
  { id: "rec-go", name: "go", title: "Go", versions: ["1.25", "1.24"], offered_versions: ["1.25", "1.24"] },
  { id: "rec-cuda", name: "cuda", title: "CUDA", versions: ["13.0", "12.6"],
    offered_versions: ["13.0", "12.6"], suggest_pci_vendor: "10de" },
];
const baseBody = { name: "orb-20260731-1950", image_id: "img-ubuntu", size: { size_id: "size-medium" }, root_disk_gib: 20 };
const draft = {
  placement: "automatic", nodeId: "", fullClone: false,
  volumes: [{ id: "vol-dev2", name: "dev-2-data", sizeGiB: "100" }],
  deviceId: "",
  recipes: [
    { recipeId: "rec-docker", version: "27.3", enabled: true },
    { recipeId: "rec-python", version: "3.13", enabled: true },
    { recipeId: "rec-node", version: "22", enabled: false },
    { recipeId: "rec-rust", version: "1.90", enabled: false },
    { recipeId: "rec-go", version: "1.25", enabled: false },
    { recipeId: "rec-cuda", version: "13.0", enabled: false },
  ],
};
const quotaAfter = [
  { resource: "millivcpu", used: 14000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 26624, cap: 65536, source: "project" },
  { resource: "public_ip", used: 4, cap: 5, source: "project" },
];
export const reference = {
  project: ref("project-ml", "ml"), candidates, devices, recipes, draft, quotaAfter, baseBody,
  summary: {
    image: "Ubuntu 24.04", size: "n1.medium · 2 vCPU · 4 GiB", network: "default / default-a",
    publicIp: "On · home-lan", sshKeys: "laptop, desktop", consolePassword: "Not set",
  },
  canCreate: true,
};

const path = "/test-create-orb-advanced/";
let assets;

export async function buildAdvancedFixture() {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-orb-advanced.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c7",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
}

export async function mountAdvanced(page, data) {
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
      <script>globalThis.c7Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

export { ref, recipes };
