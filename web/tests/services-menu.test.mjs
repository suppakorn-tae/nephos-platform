// Checks G7 filtering and markup independently of the browser and the project catalogue.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { filterServices, ServicesMenu, serviceCatalogue } = await import("../app/account/services-menu.tsx");
jsx.deregister();

const catalogue = [
  { id: "shares", label: "Shares", description: "File archives", group: "Storage", href: "/test/shares/" },
  { id: "records", label: "Records", description: "Service history", group: "Observability", href: "/test/records/" },
  { id: "preview", label: "Preview", description: "File replication", group: "Storage", href: null },
];

function renderMenu({ recentIds = [], favoriteIds = [] } = {}) {
  return renderToStaticMarkup(createElement(ServicesMenu, {
    catalogue, recentIds, favoriteIds, onOpen() {}, onActivate() {}, onToggleFavorite() {},
  }));
}

test("filtering matches label, description and category with case-insensitive terms", () => {
  assert.deepEqual(filterServices(catalogue, "  "), catalogue);
  assert.deepEqual(filterServices(catalogue, "ArCH Storage"), [catalogue[0]]);
  assert.deepEqual(filterServices(catalogue, "records"), [catalogue[1]]);
  assert.deepEqual(filterServices(catalogue, "repli"), [catalogue[2]]);
  assert.deepEqual(filterServices(catalogue, "missing"), []);
});

test("the closed popover renders the supplied groups, omitting empty shortcut groups", () => {
  const markup = renderMenu();
  assert.match(markup, /aria-expanded="false" aria-controls="([^"]+)" popoverTarget="\1"/);
  assert.match(markup, /popover="auto"/);
  assert.match(markup, /type="search" placeholder="Search services and features"/);
  assert.match(markup, /<h3>Storage<\/h3>/);
  assert.match(markup, /<h3>Observability<\/h3>/);
  assert.doesNotMatch(markup, /Recently visited|Favorites|<h3>Compute<\/h3>/);
  assert.match(markup, /<a href="\/test\/shares\/"/);
  assert.match(markup, /<button(?=[^>]*aria-disabled="true")[^>]*>.*?<strong>Preview<\/strong>/);
  assert.match(markup, />Unavailable</);
  assert.doesNotMatch(markup, /href="[^"]*preview|Favorite Preview/);
});

test("stored shortcut IDs follow their saved order and resolve only to enabled entries", () => {
  const markup = renderMenu({ recentIds: ["records", "unknown", "preview", "shares"], favoriteIds: ["shares"] });
  const recent = markup.match(/<section aria-label="Recently visited".*?<\/section>/)?.[0] ?? "";
  assert.match(recent, /href="\/test\/records\/".*href="\/test\/shares\/"/);
  assert.doesNotMatch(recent, /Preview|unknown/);
  assert.match(markup, /<section aria-label="Favorites".*href="\/test\/shares\/".*?<\/section>/);
  assert.match(markup, /aria-label="Favorite Shares" aria-pressed="true"/);
});

test("deferred catalogue entries have no destination", () => {
  assert.deepEqual(serviceCatalogue.filter(entry => entry.href === null).map(entry => entry.id), [
    "sparks", "cubes", "peering", "tailscale", "cloudflare",
  ]);
});
