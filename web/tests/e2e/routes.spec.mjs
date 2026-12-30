// Checks the browser route contract against the built static export.
import { expect, test } from "@playwright/test";
import { exportedPageFiles } from "./exported-routes.mjs";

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
      "overview", "nodes", "pools", "settings", "placement", "sign-in", "users", "projects",
      "quota-defaults", "sizes", "images", "recipes", "devices", "network", "backups", "audit",
    ].map(page => "admin/" + page),
  ].map(path => path ? path + "/index.html" : "index.html");

  expect(await exportedPageFiles()).toEqual(expected.sort());
});

test("the mock launcher links every exported screen", async () => {
  const { sections } = await import("../../mocks/routes.mjs");
  const routes = Object.values(sections).flat().map(path => path ? path + "/index.html" : "index.html");
  expect(routes.sort()).toEqual(await exportedPageFiles());
});
