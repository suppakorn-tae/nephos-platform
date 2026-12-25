// Checks the browser route contract against the built static export.
import { readdir } from "node:fs/promises";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

test("the export contains exactly the MVP 1 browser routes", async () => {
  // This allowlist comes from the browser route table in docs/design/handoff.md.
  const expected = [
    "", "sign-in", "projects", "account/profile", "account/ssh-keys",
    ...[
      "overview", "operations", "members", "quotas", "settings", "orbs", "images", "devices",
      "volumes", "snapshots", "backups", "vpcs", "security-groups", "public-ips",
      "virtual-ips", "dns", "metrics", "dashboards", "alerts", "activity",
    ].map(page => "project/" + page),
    ...[
      "overview", "nodes", "pools", "settings", "users", "projects", "sizes", "images",
      "recipes", "devices", "network", "backups", "audit",
    ].map(page => "admin/" + page),
  ].map(path => path ? path + "/index.html" : "index.html");

  const files = await readdir(new URL("../../out/", import.meta.url), { recursive: true });
  const pages = files.filter(path => path.endsWith(".html")
    && !["404.html", "404/index.html", "_not-found/index.html"].includes(path));
  expect(pages.sort()).toEqual(expected.sort());
});
