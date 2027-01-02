// Exercises the dashboard HTTP boundary with synthetic responses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient, startOidcUrl } from "../data/client.ts";
import { operations } from "../data/contract.ts";
import {
  authConfigFixture, changeMyPasswordFixture, listMembersFixture, loginFixture, listProjectsFixture,
  meFixture, orbConsoleFixture, orbCreateFixtures, orbListFixture, orbScopeFixture, orbSshConfigFixture,
  updateMeFixture,
} from "./contract.ts";

test("Orb access bindings keep credentials in create requests and use scoped reads", () => {
  const base = "/api/v1/projects/{project}/orbs";
  assert.deepEqual(operations.createOrb, { method: "POST", url: base });
  assert.deepEqual(operations.listOrbs, { method: "GET", url: base });
  assert.deepEqual(operations.getOrb, { method: "GET", url: `${base}/{orb}` });
  assert.deepEqual(operations.getOrbSshConfig, { method: "GET", url: `${base}/{orb}/ssh-config` });
  assert.deepEqual(operations.openOrbConsole, { method: "GET", url: `${base}/{orb}/console` });
  assert.deepEqual(orbCreateFixtures.map(({ ssh }) => Object.keys(ssh)), [
    ["generate"], ["password"], ["key_ids", "password"],
  ]);
  assert.deepEqual(orbConsoleFixture, { ...orbScopeFixture, read_only: true });
  assert.match(orbSshConfigFixture, /^Host fixture-orb\n/);
  assert.equal(orbListFixture.items[0].console_autologin, undefined);
  assert.equal(orbListFixture.items[1].console_autologin, false);
  assert.equal(JSON.stringify(orbListFixture).includes("synthetic-password"), false);
});

test("login and listProjects accept their typed contract fixtures", async () => {
  const login = createClient(async () => globalThis.Response.json(loginFixture.output));
  assert.deepEqual(await login.login(loginFixture.input), loginFixture.output);

  const projects = createClient(async () => globalThis.Response.json(listProjectsFixture.output));
  assert.deepEqual(await projects.listProjects(listProjectsFixture.input), listProjectsFixture.output);
});

test("auth config is a cancellable read and accepts the nullable SSO label", async () => {
  const signal = new globalThis.AbortController().signal;
  const config = { ...authConfigFixture, sso: { enabled: false, button_label: null } };
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/auth/config");
    assert.equal(options.method, "GET");
    assert.equal(options.signal, signal);
    return globalThis.Response.json(config);
  });
  assert.deepEqual(await api.getAuthConfig(signal), config);
  const malformed = createClient(async () => globalThis.Response.json({ ...config, sso: { enabled: "false" } }));
  await assert.rejects(malformed.getAuthConfig(), { status: 0 });
  assert.equal(startOidcUrl({ return_to: "/projects/" }), "/api/v1/auth/oidc/authorize?return_to=%2Fprojects%2F");
});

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

test("listMembers encodes the project path and sends only its declared query", async () => {
  const signal = new globalThis.AbortController().signal;
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/projects/0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07/members?page_size=25&role=viewer");
    assert.equal(options.method, "GET");
    assert.equal(options.signal, signal);
    return globalThis.Response.json(listMembersFixture.output);
  });
  assert.deepEqual(await api.listMembers(listMembersFixture.input, signal), listMembersFixture.output);
  // A member without its required account identity cannot reach the table.
  const malformed = createClient(async () => globalThis.Response.json({
    items: [{ role: "owner", added_at: "2026-10-02T09:00:00Z", account: { id: "x" } }], total_size: 1,
  }));
  await assert.rejects(malformed.listMembers(listMembersFixture.input), { status: 0 });
});

test("logout posts once and settles on the empty 204 reply", async () => {
  let calls = 0;
  const signal = new globalThis.AbortController().signal;
  const api = createClient(async (url, options) => {
    calls++;
    assert.equal(url, "/api/v1/auth/logout");
    assert.equal(options.method, "POST");
    assert.equal(options.signal, signal);
    return new globalThis.Response(null, { status: 204 });
  });
  assert.equal(await api.logout(signal), undefined);
  assert.equal(calls, 1);
  const denied = createClient(async () => new globalThis.Response("denied", { status: 401 }));
  await assert.rejects(denied.logout(), { status: 401 });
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

test("safe request IDs survive HTTP and malformed-response errors without exposing problem text", async () => {
  const unavailable = createClient(async () => globalThis.Response.json({
    request_id: "req-128", detail: "private service data",
  }, { status: 503 }));
  await assert.rejects(unavailable.listProjects(), {
    status: 503, requestId: "req-128", message: "Request failed (HTTP 503)",
  });
  const invalid = createClient(async () => new globalThis.Response("broken", {
    headers: { "X-Request-Id": "req-129" },
  }));
  await assert.rejects(invalid.listProjects(), { status: 0, requestId: "req-129" });
  const unsafe = createClient(async () => globalThis.Response.json({ request_id: "secret with spaces" }, { status: 403 }));
  await assert.rejects(unsafe.listProjects(), { status: 403, requestId: undefined });
});

test("getMe keeps the profile etag from the response header", async () => {
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/me");
    assert.equal(options.method, "GET");
    return globalThis.Response.json(meFixture, { headers: { ETag: '"me-1"' } });
  });
  const me = await api.getMe();
  assert.equal(me.etag, '"me-1"');
  assert.equal(me.account.username, "tae");
  const malformed = createClient(async () => globalThis.Response.json({ account: { id: "x" } }));
  await assert.rejects(malformed.getMe(), { status: 0 });
});

test("updateMe patches with If-Match and changeMyPassword settles on the empty 204", async () => {
  const sent = [];
  const api = createClient(async (url, options) => {
    sent.push({ url, method: options.method, headers: options.headers, body: JSON.parse(options.body) });
    if (options.method === "PATCH") {
      const saved = { ...meFixture, account: { ...meFixture.account, email: "new@homelab.lan" } };
      return globalThis.Response.json(saved, { headers: { ETag: '"me-2"' } });
    }
    return new globalThis.Response(null, { status: 204 });
  });
  const saved = await api.updateMe(updateMeFixture.input);
  assert.deepEqual(sent[0], {
    url: "/api/v1/me",
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": '"me-1"' },
    body: { email: "tae@homelab.lan", time_zone: "Asia/Bangkok" },
  });
  assert.equal(saved.etag, '"me-2"');
  assert.equal(await api.changeMyPassword(changeMyPasswordFixture.input), undefined);
  assert.equal(sent[1].url, "/api/v1/me/password");
  assert.equal(sent[1].method, "POST");
  assert.deepEqual(sent[1].body, changeMyPasswordFixture.input);
});
