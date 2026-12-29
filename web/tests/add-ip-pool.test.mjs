/* global Response */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../data/client.ts";

const node = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20";
const draft = {
  name: "lab-net", subnet_cidr: "192.0.2.0/25", range_start: "192.0.2.9", range_end: "192.0.2.12",
  bindings: [{ node_id: node, interface: "eth2.120" }],
};
const item = { name: "eth2.120", link_up: true, vlan_id: 120 };

test("A20 client reads per-node inventory and sends the create key as a header", async () => {
  const calls = [];
  const pool = { ...draft, id: node, is_default: false, nodes: [{ id: node, name: "lab" }] };
  const api = createClient(async (url, options) => {
    calls.push({ url, method: options.method, headers: options.headers, body: options.body });
    return options.method === "GET"
      ? Response.json({ items: [item], next_page_token: "more" })
      : Response.json(pool, { status: 201, headers: { ETag: '"created"' } });
  });

  assert.deepEqual(await api.listNodeInterfaces({ node, page_token: "a+b" }), { items: [item], next_page_token: "more" });
  assert.deepEqual(await api.createIpPool({ ...draft, idempotency_key: "a20-create" }), { ...pool, etag: '"created"' });
  assert.deepEqual(calls, [
    { url: `/api/v1/admin/nodes/${node}/interfaces?page_token=a%2Bb`, method: "GET", headers: {}, body: undefined },
    { url: "/api/v1/admin/ip-pools", method: "POST", headers: {
      "Content-Type": "application/json", "Idempotency-Key": "a20-create",
    }, body: JSON.stringify(draft) },
  ]);
});

test("A20 client rejects malformed interface rows and malformed create responses", async () => {
  const api = createClient(async () => Response.json({ items: [{ ...item, vlan_id: 4095 }] }));
  await assert.rejects(api.listNodeInterfaces({ node }), /Invalid response/);
  await assert.rejects(api.createIpPool(draft), /Invalid response/);
});
