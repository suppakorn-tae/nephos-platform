// Validate development responses with the same client used by the dashboard.
import assert from "node:assert/strict";
import { test } from "node:test";
import { URL, URLSearchParams } from "node:url";
import { operations } from "../data/contract.ts";
import { createClient } from "../data/client.ts";
import { dashboardData, matchOperation } from "../mocks/dashboard.mjs";
import { id } from "../mocks/projects.mjs";
import { launcher, sections } from "../mocks/routes.mjs";

test("the development launcher covers the dashboard route inventory", () => {
  assert.equal(new Set(Object.values(sections).flat()).size, 41);
  assert.match(launcher("default"), /project\/overview\/\?project=/);
});

test("the mock router recognizes the Orb console upgrade path", () => {
  assert.deepEqual(matchOperation("GET", `/api/v1/projects/${id(100)}/orbs/${id(17)}/console`),
    { name: "openOrbConsole", project: id(100), orb: id(17) });
});

for (const [key, op] of Object.entries(operations)) {
  if (op.method !== "GET" || ["streamEvents", "openOrbConsole", "startOidc", "finishOidc"].includes(key)) continue;
  test(`mock dashboard serves ${key}`, async () => {
    const input = {};
    const path = op.url.replace(/\{(\w+)\}/g, (_, param) => input[param] = id(({ range: 13, ip_pool: 14, node: 10, key: 15, operation: 16, orb: 17, user: 2, recipe: 12 })[param] ?? 100));
    assert.equal(matchOperation("GET", path).name, key);
    const data = dashboardData(new URLSearchParams(), "default", input.project, input.orb);
    assert.ok(Object.hasOwn(data, key));
    const client = createClient(async url => {
      const route = matchOperation("GET", new URL(url, "http://localhost").pathname);
      assert.equal(route.name, key);
      return globalThis.Response.json(data[key], { headers: { ETag: '"mock-1"' } });
    });
    if (client[key]) await client[key](Object.keys(input).length ? input : undefined);
  });
}
