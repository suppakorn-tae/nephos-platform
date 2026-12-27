// Checks grouped rail markup, current items and focusable unavailable controls.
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
const { NavRail } = await import("../components/nav-rail.tsx");
const { AppShell } = await import("../components/app-shell.tsx");
jsx.deregister();

const items = [
  { id: "archives", label: "Archives", group: "Storage", href: "/archives/", icon: "A", current: "location" },
  { id: "copies", label: "Copies", group: "Storage", href: null, icon: "C" },
  { id: "status", label: "Status", group: "Operations", href: "/status/", icon: "S" },
];

function renderRail(entries = items) {
  return createElement(NavRail, { label: "Workspace navigation", items: entries, onActivate() {} });
}

test("the rail labels each group and control and marks the owner's current location", () => {
  const markup = renderToStaticMarkup(renderRail());
  assert.match(markup, /^<nav class="nav-rail" aria-label="Workspace navigation">/);
  assert.deepEqual([...markup.matchAll(/<ul[^>]+aria-label="([^"]+)"/g)].map(match => match[1]), ["Storage", "Operations"]);
  assert.match(markup, /href="\/archives\/" aria-label="Archives" aria-current="location"/);
  assert.match(markup, /href="\/status\/" aria-label="Status"><span[^>]+aria-hidden="true">S<\/span>/);

  const moved = renderToStaticMarkup(renderRail(items.map(item => ({ ...item, current: item.id === "status" ? "page" : undefined }))));
  assert.match(moved, /href="\/status\/" aria-label="Status" aria-current="page"/);
  assert.equal([...moved.matchAll(/aria-current=/g)].length, 1);
});

test("unavailable items have a focusable button and a tooltip description without a destination", () => {
  const markup = renderToStaticMarkup(renderRail());
  const button = markup.match(/<button[^>]+aria-label="Copies"[^>]+>/)?.[0];
  assert.ok(button);
  assert.match(button, /aria-disabled="true"/);
  assert.doesNotMatch(button, /\s(?:disabled|tabindex|href|aria-current)(?:\s|=|>)/i);
  const description = button.match(/aria-describedby="([^"]+)"/)?.[1];
  assert.ok(description);
  assert.ok(markup.includes(`role="tooltip" hidden=""><span class="nav-rail-tooltip-label">Copies<span id="${description}" class="nav-rail-unavailable">Unavailable</span>`));
});

test("the shell renders the rail beside the main landmark under one banner", () => {
  const markup = renderToStaticMarkup(createElement(AppShell, { menuPlacement: "rail", menu: renderRail() },
    createElement("main", null, "Page")));
  assert.equal([...markup.matchAll(/<header\b/g)].length, 1);
  assert.match(markup, /<\/header><div class="app-shell-with-rail"><nav\b/);
  assert.match(markup, /<\/nav><div class="app-shell-page"><main>Page<\/main><\/div><\/div>$/);
});
