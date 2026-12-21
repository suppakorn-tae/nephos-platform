// Exercises the dashboard HTTP boundary with synthetic responses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../data/client.ts";

test("project reads encode tokens and cancel with their caller", async () => {
  const signal = new globalThis.AbortController().signal;
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/projects?page_token=a%2Bb%26c");
    assert.equal(options.signal, signal);
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "same-origin");
    return globalThis.Response.json({ items: [], total_size: 0 });
  });
  assert.deepEqual(await api.listProjects({page_token: "a+b&c"}, signal), {items: [], total_size: 0});
});

test("login posts once and never echoes a failed response", async () => {
  let calls = 0;
  const credentials = { username: "demo", password: "synthetic" };
  const api = createClient(async (url, options) => {
    calls++;
    assert.equal(url, "/api/v1/auth/login");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), credentials);
    return new globalThis.Response("synthetic", { status: 401 });
  });
  await assert.rejects(api.login(credentials), { status: 401, message: "Request failed (HTTP 401)" });
  assert.equal(calls, 1);
});

test("malformed records cannot become links or sessions", async () => {
  const api = createClient(async () => globalThis.Response.json({
    total_size: 1, items: [{ name: "lab", id: "../", created_at: "2026-01-01T00:00:00Z" }],
  }));
  await assert.rejects(api.listProjects(), { status: 0 });
  await assert.rejects(api.login({ username: "demo", password: "synthetic" }), { status: 0 });
});
