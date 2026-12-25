// Exercises the A13 sign-in configuration bindings at the dashboard HTTP boundary.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../data/client.ts";
import { ssoConfigFixture, ssoConfigUpdateFixture } from "./contract.ts";

test("getSsoConfig reads the admin sign-in settings once and rejects malformed shapes", async () => {
  const signal = new globalThis.AbortController().signal;
  const api = createClient(async (url, options) => {
    assert.equal(url, "/api/v1/admin/sign-in");
    assert.equal(options.method, "GET");
    assert.equal(options.signal, signal);
    return globalThis.Response.json(ssoConfigFixture);
  });
  assert.deepEqual(await api.getSsoConfig(signal), ssoConfigFixture);
  const malformed = createClient(async () => globalThis.Response.json({ enabled: "yes", etag: 7 }));
  await assert.rejects(malformed.getSsoConfig(), { status: 0 });
});

test("setSsoConfig returns the etag as If-Match and keeps read-only fields out of the body", async () => {
  const sent = [];
  const api = createClient(async (url, options) => {
    sent.push({ url, method: options.method, headers: options.headers, body: JSON.parse(options.body) });
    assert.equal(url, "/api/v1/admin/sign-in");
    assert.equal(options.method, "PUT");
    assert.equal(options.headers["If-Match"], ssoConfigFixture.etag);
    return globalThis.Response.json(ssoConfigFixture);
  });
  assert.deepEqual(await api.setSsoConfig(ssoConfigUpdateFixture), ssoConfigFixture);
  assert.deepEqual(sent, [{
    url: "/api/v1/admin/sign-in",
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": '"sso-config-1"' },
    body: {
      enabled: true,
      issuer: "https://idm.homelab.lan/oauth2/openid/nephos",
      client_id: "nephos",
      client_secret: "synthetic-secret",
      button_label: "Sign in with Homelab SSO",
    },
  }]);
});

test("setSsoConfig omits If-Match without an etag and surfaces 412 for review", async () => {
  const sent = [];
  const api = createClient(async (url, options) => {
    sent.push(options.headers);
    return new globalThis.Response("", { status: 412 });
  });
  const withoutEtag = { enabled: false, issuer: null, client_id: null, button_label: null };
  await assert.rejects(api.setSsoConfig(withoutEtag), { status: 412 });
  assert.deepEqual(sent, [{ "Content-Type": "application/json" }]);
});
