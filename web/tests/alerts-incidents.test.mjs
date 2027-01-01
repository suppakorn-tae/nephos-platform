// Exercises O5 rendering: the incidents table follows the owner's rows, filters, permissions and clock.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  // The shell reuses ProjectScope, which reads Next router state; the markup test stubs it.
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      const navStub = [
        "export function useSearchParams() { return new URLSearchParams(); }",
        "export function usePathname() { return '/project/alerts/'; }",
      ].join(String.fromCharCode(10));
      return { format: "module", source: navStub, shortCircuit: true };
    }
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { AlertsIncidentsView } = await import("../app/project/monitoring/alerts-incidents.tsx");
const { referenceData, alternateData } = await import("../tests/fixtures/alerts-incidents.tsx");
jsx.deregister();

const inert = () => assert.fail("Rendering O5 must not emit a callback");

function render(data, overrides = {}) {
  const state = {
    kind: "ready", result: data.result, query: data.query, timeWindow: data.timeWindow,
    pageNumber: 1, offset: 0, hiddenColumns: [], openIncidents: data.openIncidents,
    canCreatePolicy: data.canCreatePolicy, canAcknowledge: data.canAcknowledge,
  };
  return renderToStaticMarkup(createElement(AlertsIncidentsView, {
    project: data.project, projectName: data.projectName, state, tab: "incidents",
    now: new Date(data.now),
    onAction: inert, onTabChange: inert, onQueryChange: inert, onClearFilters: inert,
    onRemoveTimeWindow: inert, onColumnChange: inert, onPage: inert,
    ...overrides,
  }));
}

test("O5 renders the incidents table from the owner's rows, counts and clock", () => {
  const markup = render(referenceData);
  // The entry path, heading copy and primary action from the PNG.
  assert.match(markup, /ml[\s\S]*Monitoring[\s\S]*>Alerts</);
  assert.ok(markup.includes("Problems in ml. They ring the bell; other channels come later."));
  assert.match(markup, /data-service="monitoring"/);
  assert.match(markup, />\s*Create policy</);
  // The shared tab strip keeps the Incidents tab current with the owner's open count.
  assert.match(markup, /aria-label="Alerts views"/);
  assert.match(markup, /<button[^>]*aria-current="page"[^>]*>[\s\S]*?Incidents<span class="o5-tab-count"> 2</);
  assert.match(markup, /<button(?![^>]*aria-current)[^>]*>[\s\S]*?Policies</);
  // The panel title carries the result count beside the list title.
  assert.match(markup, /<h2[^>]*>Incidents<span[^>]*> \(4\)<\/span>/);
  for (const label of ["Alert", "Policy", "Resource", "Started", "Duration", "Status"]) {
    assert.ok(markup.includes(label), "missing column " + label);
  }
  // Rows follow the message-desc query, and the sort arrow matches the actual order.
  const order = ["train-3 CPU above 80% for 15 min", "lab-legacy uses a reserved range",
    "forge-2 not answering", "Backup failed: NAS folder full"];
  let previous = -1;
  for (const message of order) {
    const index = markup.indexOf(message);
    assert.ok(index > previous, "row out of order: " + message);
    previous = index;
  }
  assert.match(markup, /aria-sort="descending"/);
  // Started and Duration follow the design copy and the owner's clock.
  assert.ok(markup.includes("Today, 11:40"));
  assert.ok(markup.includes("1 h 05 min"));
  assert.ok(markup.includes("Today, 13:00"));
  assert.ok(markup.includes("5 h 51 min"));
  assert.ok(markup.includes("Today, 14:08"));
  assert.ok(markup.includes("4 h 43 min"));
  assert.ok(markup.includes("Today, 13:51"));
  assert.ok(markup.includes("5 h 00 min"));
  // Status badges keep the family variants.
  assert.equal((markup.match(/>Open</g) ?? []).length, 2);
  assert.ok(markup.includes(">Resolved<"));
  assert.ok(markup.includes(">Acknowledged<"));
  // Only open rows carry the member Acknowledge action.
  assert.equal((markup.match(/aria-label="Acknowledge /g) ?? []).length, 2);
  assert.ok(markup.includes("aria-label=\"Details for forge-2 not answering\""));
  // Applied criteria render as a removable chip plus inline Clear filters.
  assert.match(markup, /class="o5-chip"[\s\S]*?Last 7 days[\s\S]*?aria-label="Remove Last 7 days filter"/);
  assert.match(markup, />Clear filters</);
  // The footer range and paging state match a single 25-row page.
  assert.match(markup, /1–4 of 4/);
  assert.match(markup, />Rows per page</);
  const footer = markup.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.equal((footer.match(/aria-disabled="true"/g) ?? []).length, 2);
});

test("O5 keeps shared controls and never renders tab roles or dialogs", () => {
  const markup = render(referenceData);
  assert.ok(markup.includes("aria-label=\"Filter incidents\""));
  assert.equal((markup.match(/role="combobox"/g) ?? []).length, 2, "status filter and rows per page");
  // Radix Select carries one aria-hidden native select; no other native control appears.
  assert.doesNotMatch(markup, /<select(?![^>]*aria-hidden)|<dialog|<summary|role="tab"|role="tablist"/);
  // Unapplied filters stay selectors: no chip or Clear filters without applied criteria.
  const clean = render({ ...referenceData, timeWindow: null });
  assert.ok(!clean.includes("class=\"o5-chip\""));
  assert.ok(!clean.includes(">Clear filters<"));
  assert.match(clean, />Status</);
});

test("O5 follows changed values and lost permissions", () => {
  const markup = render(alternateData);
  // A viewer loses the Acknowledge action and the disabled Create policy entry stays visible.
  assert.ok(!markup.includes("Acknowledge"));
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*>[\s\S]*?Create policy/);
  // The critical severity renders the danger icon; a null policy and resource render em dashes.
  assert.ok(markup.includes("o5-severity-critical"));
  assert.ok(!markup.includes("o5-severity-warning"));
  assert.equal((markup.match(/—<\/td>/g) ?? []).length, 2);
  // Different clock and values produce different labels; no filters means no chip or Clear filters.
  assert.ok(markup.includes("Today, 08:15"));
  assert.ok(markup.includes("1 h 15 min"));
  assert.ok(!markup.includes("class=\"o5-chip\""));
  // Clear filters stays reserved for applied criteria: the status filter is one.
  assert.ok(markup.includes(">Clear filters<"));
  assert.match(markup, /1–1 of 1/);
});

test("O5 renders loading, denied and failed states without the table", () => {
  const loading = render(referenceData, { state: { kind: "loading" } });
  assert.ok(loading.includes("Loading incidents in ml…"));
  assert.ok(!loading.includes("forge-2 not answering"));
  const denied = render(referenceData, { state: { kind: "denied", instruction: "Access denied." } });
  assert.ok(denied.includes("You don’t have access"));
  assert.ok(denied.includes("Back to project"));
  assert.ok(!denied.includes("forge-2 not answering"));
  const failed = render(referenceData, { state: { kind: "error", instruction: "Try again.", requestId: "req-1" } });
  assert.ok(failed.includes("Alerts failed to load."));
  assert.ok(failed.includes("req-1"));
  assert.ok(failed.includes(">Retry<"));
});
