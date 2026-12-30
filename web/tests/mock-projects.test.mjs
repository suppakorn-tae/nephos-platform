// Exercise the G3 development fixtures through the same response guards as the browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { URL, URLSearchParams } from "node:url";
import { createClient } from "../data/client.ts";
import { directory, session } from "../mocks/projects.mjs";

test("the development directory validates and preserves distinct shared names", async () => {
  const api = createClient(async url => {
    const params = new URL(url, "http://localhost").searchParams;
    return globalThis.Response.json(directory(params));
  });
  const page = await api.listProjects({ order_by: "name asc" });
  assert.equal(page.total_size, 6);
  assert.equal(page.items[0].name, "lab");
  const duplicates = page.items.filter(p => p.name === "scratch");
  assert.equal(duplicates.length, 2);
  assert.equal(duplicates[0].created_by.id, session.account.id);
  assert.notEqual(duplicates[1].created_by.id, session.account.id);
});

test("the empty and paged scenarios use stable cursors", () => {
  const params = new URLSearchParams({ page_size: "25" });
  assert.equal(directory(params, "empty").items.length, 0);
  const ids = [];
  for (const count of [25, 25, 6]) {
    const page = directory(params, "paged");
    assert.equal(page.items.length, count);
    ids.push(...page.items.map(p => p.id));
    if (count === 6) assert.equal(page.next_page_token, undefined);
    else params.set("page_token", page.next_page_token);
  }
  assert.equal(new Set(ids).size, 56);
});
