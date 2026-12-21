// Checks that the dashboard runs with the exact versions in its manifests.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import next from "next/package.json" with { type: "json" };
import dashboard from "../package.json" with { type: "json" };

test("the installed dashboard toolchain matches its pins", () => {
  const nodePin = readFileSync(new URL("../.node-version", import.meta.url), "utf8").trim();
  assert.equal(dashboard.engines.node, nodePin);
  assert.equal(process.versions.node, nodePin);

  const pnpmPin = dashboard.packageManager.replace("pnpm@", "pnpm/");
  assert.equal(process.env.npm_config_user_agent?.split(" ")[0], pnpmPin);
  assert.equal(next.version, dashboard.dependencies.next);
});
