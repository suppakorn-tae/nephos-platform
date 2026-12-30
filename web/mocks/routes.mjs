// Mirrors the exported route inventory, including screens which are still shells.
import { id } from "./projects.mjs";

export const sections = {
  Dashboard: ["", "sign-in", "projects", "account/profile", "account/ssh-keys"],
  Project: ["overview", "operations", "members", "quotas", "settings", "orbs", "images", "devices",
    "volumes", "snapshots", "backups", "vpcs", "security-groups", "public-ips", "virtual-ips", "dns",
    "metrics", "dashboards", "alerts", "activity"].map(page => "project/" + page),
  Administration: ["overview", "nodes", "pools", "settings", "placement", "sign-in", "users", "projects",
    "quota-defaults", "sizes", "images", "recipes", "devices", "network", "backups", "audit"].map(page => "admin/" + page),
};

export function launcher(scenario) {
  const modes = ["default", "empty", "slow", "error", "paged"];
  const mode = modes.includes(scenario) ? scenario : "default";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  <title>Nephos development</title><style>
  body{font:15px system-ui;margin:4vw;background:#f4f5f7;color:#141820}
  main{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
  section{background:white;padding:0 20px 20px;border:1px solid #e2e5ea;border-radius:6px}
  a{color:#2449c2;padding:6px;display:block}nav a{display:inline-block}h2{font-size:18px}
  </style><h1>Nephos development</h1><p>Synthetic administrator session. Writes are unavailable. Some routes are shells.</p>
  <nav>${modes.map(m => m === mode ? `<strong>${m}</strong>` : `<a href="?mock=${m}">${m}</a>`).join(" ")}</nav>
  <main>${Object.entries(sections).map(([group, paths]) => `<section><h2>${group}</h2>${paths.map(path => {
    const query = new globalThis.URLSearchParams();
    if (path.startsWith("project/")) query.set("project", id(100));
    if (mode !== "default") query.set("mock", mode);
    return `<a href="/${path ? path + "/" : ""}${query.size ? "?" + query : ""}">${path || "Home"}</a>`;
  }).join("")}</section>`).join("")}</main></html>`;
}
