// Verifies the dashboard echoes the session CSRF token on cookie-authenticated writes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient, setCsrfToken } from "../data/client.ts";

const session = {
  account: {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
    kind: "local",
    username: "tae",
    display_name: "Tae",
  },
  is_admin: false,
  expires_at: "2027-01-01T00:00:00Z",
  auth: "session",
  csrf_token: "csrf-1",
};

test("the session read seeds X-CSRF-Token on unsafe requests only", async () => {
  const seen = [];
  const api = createClient(async (url, options) => {
    seen.push({ url, method: options.method, headers: options.headers });
    if (url === "/api/v1/auth/session") return globalThis.Response.json(session);
    return new globalThis.Response(null, { status: 204 });
  });

  setCsrfToken(undefined);
  await api.markNotificationsRead({ through_id: 1 });
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], undefined);

  await api.getSession();
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], undefined);

  await api.markNotificationsRead({ through_id: 2 });
  assert.equal(seen.at(-1).method, "POST");
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], "csrf-1");
  assert.equal(seen.at(-1).headers["Content-Type"], "application/json");
});

test("login seeds the token and a caller can override or clear it", async () => {
  const seen = [];
  const api = createClient(async (url, options) => {
    seen.push({ headers: options.headers });
    if (url === "/api/v1/auth/login") return globalThis.Response.json({ ...session, csrf_token: "csrf-2" });
    return globalThis.Response.json({ items: [], total_size: 0, next_page_token: null });
  });

  setCsrfToken(undefined);
  await api.login({ username: "tae", password: "synthetic" });
  await api.listProjects({});
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], undefined);

  await api.markNotificationsRead({ through_id: 3 });
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], "csrf-2");

  setCsrfToken("csrf-3");
  await api.markNotificationsRead({ through_id: 4 });
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], "csrf-3");

  setCsrfToken(undefined);
  await api.markNotificationsRead({ through_id: 5 });
  assert.equal(seen.at(-1).headers["X-CSRF-Token"], undefined);
});
