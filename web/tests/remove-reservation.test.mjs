import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";
import { ipv4CidrsOverlap } from "../lib/ipv4-cidr.ts";
import { revisedCidr } from "./fixtures/remove-reservation.mjs";

test("U18-A66 renders owner-provided impact, version and write availability", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { RemoveReservation } from "./app/admin/network/remove-reservation";
        export const render = props => renderToStaticMarkup(createElement(RemoveReservation, props));
      `,
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false,
    loader: { ".css": "empty" },
  });
  const fixture = { exports: {} };
  compileFunction(bundle.outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render } = fixture.exports;
  const target = { id: "training", label: "Training LAN", cidr: revisedCidr, conflicting_vpcs: [{ name: "training-vpc" }] };
  const props = { target, remainingReservations: ["172.22.31.128/25"], busy: false };
  const ready = render({ ...props, version: '"range-2"', review: true });

  for (const text of ["Remove the Training LAN reservation?", revisedCidr, "training-vpc", "172.22.31.128/25",
    "IP pool blocks it", "This reservation changed", "Cancel"]) assert.ok(ready.includes(text), text);
  assert.match(ready, /<button(?=[^>]*type="submit")(?=[^>]* disabled="")[^>]*>/);

  const denied = render({ ...props, version: '"range-2"', blockedReason: "Permission changed." });
  assert.match(denied, /Permission changed/);
  assert.match(denied, /Refresh reservation/);
  assert.doesNotMatch(denied, /<input|type="submit"/);
  const failed = render({ ...props, problem: "Could not load current settings." });
  assert.match(failed, /Could not load current settings/);
  assert.match(failed, /Refresh reservation/);
  assert.doesNotMatch(failed, /type="submit"/);
});

test("U18-A66 checks full IPv4 CIDRs across non-/24 boundaries", () => {
  for (const [left, right, overlaps] of [
    [revisedCidr, "172.22.31.128/25", true],
    [revisedCidr, "172.22.31.255/32", true],
    [revisedCidr, "172.22.32.0/24", false],
    ["100.64.0.0/10", "100.63.255.255/32", false],
    ["0.0.0.0/0", "255.255.255.255/32", true],
    ["10.2.1.4/23", "10.2.0.0/25", true],
    ["10.2.0.0/33", "10.2.0.0/25", false],
  ]) {
    assert.equal(ipv4CidrsOverlap(left, right), overlaps);
    assert.equal(ipv4CidrsOverlap(right, left), overlaps);
  }
});
