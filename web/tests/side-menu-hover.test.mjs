// Checks the service rail starts collapsed and derives its controls from its inputs.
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
jsx.deregister();

test("the service trigger starts collapsed and controls a single set of permission-aware links", () => {
  const markup = renderToStaticMarkup(createElement(NavRail, {
    label: "Storage navigation",
    flyout: { service: { label: "Archives", icon: "A" }, footerGroup: "Administration" },
    items: [
      { id: "snapshots", label: "Snapshots", icon: "S", href: "/snapshots/", group: "Storage", current: "page" },
      { id: "audit", label: "Audit", icon: "U", href: null, group: "Administration" },
    ],
    onActivate() {},
  }));
  assert.match(markup, /data-flyout="closed"/);
  const trigger = markup.match(/<button[^>]+aria-label="Archives side menu"[^>]*>/)?.[0];
  assert.match(trigger, /aria-expanded="false"/);
  const region = trigger.match(/aria-controls="([^"]+)"/)[1];
  assert.ok(markup.includes(`class="nav-rail-groups" id="${region}"`));
  assert.doesNotMatch(markup, /Keep menu open/);
  assert.equal([...markup.matchAll(/<a /g)].length, 1);
  assert.match(markup, /href="\/snapshots\/" aria-label="Snapshots" aria-current="page"/);
  assert.match(markup, /aria-label="Administration" data-footer="true"/);
  assert.match(markup, /<button[^>]+aria-label="Audit"[^>]+aria-disabled="true"/);
  assert.doesNotMatch(markup, /data-pin-hint/);
});

test("T3 opts into the pin hint without opening the rail or invoking callbacks on mount", () => {
  const markup = renderToStaticMarkup(createElement(NavRail, {
    label: "Service navigation",
    items: [],
    onActivate: assert.fail,
    flyout: {
      service: { label: "Archives", icon: "A" },
      canPin: true,
      onOpenChange: assert.fail,
      onPin: assert.fail,
    },
  }));
  assert.match(markup, /data-flyout="closed" data-pin-hint="true"/);
  assert.match(markup, /aria-expanded="false"/);
  assert.doesNotMatch(markup, /Keep menu open/);
});

test("T4 renders the owner's pin, selection and route permissions on mount without emitting actions", () => {
  const markup = renderToStaticMarkup(createElement(NavRail, {
    label: "Storage navigation",
    flyout: {
      service: { label: "Volume", icon: "V" },
      pinned: true,
      canPin: false,
      onPin: assert.fail,
      onPinnedChange: assert.fail,
      onOpenChange: assert.fail,
    },
    items: [
      { id: "copies", label: "Copies", icon: "C", href: "/copies/", group: "Storage", current: "location" },
      { id: "audit", label: "Audit", icon: "A", href: null, group: "Storage" },
    ],
    onActivate: assert.fail,
  }));
  assert.match(markup, /data-flyout="open" data-pinned="true"/);
  assert.match(markup, /aria-expanded="true"[^>]+aria-label="Volume side menu"/);
  assert.match(markup, /aria-label="Keep menu open" aria-pressed="true"(?![^>]*aria-disabled)/);
  assert.match(markup, /class="nav-rail-text">Copies<\/span>/);
  assert.match(markup, /href="\/copies\/" aria-label="Copies" aria-current="location"/);
  assert.match(markup, /<button[^>]+aria-label="Audit"[^>]+aria-disabled="true"/);
  assert.equal([...markup.matchAll(/<a /g)].length, 1);
});

test("T5 renders only the supplied active service and its permitted destinations", () => {
  const render = (id, label, items) => renderToStaticMarkup(createElement(NavRail, {
    label: "Service navigation",
    flyout: {
      service: { id, label, icon: "◇", items },
      pinned: true,
      onPinnedChange: assert.fail,
    },
    onActivate: assert.fail,
  }));
  const copies = { id: "copies", label: "Copies", icon: "C", href: "/copies/", group: "Storage", current: "page" };
  const before = render("archive", "Archive", [copies]);
  assert.match(before, /aria-label="Archive side menu"/);
  assert.match(before, /href="\/copies\/" aria-label="Copies" aria-current="page"/);

  const changed = render("network", "Network", [
    { id: "rules", label: "Access rules", icon: "R", group: "Network", href: "/rules/", current: "page" },
    { id: "connections", label: "Connections", icon: "N", group: "Network", href: null },
  ]);
  assert.match(changed, /data-flyout="open" data-pinned="true"/);
  assert.match(changed, /aria-label="Network side menu"/);
  assert.match(changed, /href="\/rules\/" aria-label="Access rules" aria-current="page"/);
  assert.match(changed, /<button[^>]+aria-label="Connections"[^>]+aria-disabled="true"/);
  assert.equal([...changed.matchAll(/<a /g)].length, 1);
  assert.doesNotMatch(changed, /Archive|Copies/);
});
