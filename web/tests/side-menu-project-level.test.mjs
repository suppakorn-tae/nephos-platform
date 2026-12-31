// Checks that the T6 markup follows the project owner's local inputs.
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

function renderProject(project, { open, pinned }) {
  const onInteraction = () => assert.fail("Rendering must not emit navigation callbacks");
  return renderToStaticMarkup(createElement(NavRail, {
    label: "Project navigation",
    flyout: { project, open, pinned, footerGroup: "Administration", canPin: true,
      onOpenChange: onInteraction, onPinnedChange: onInteraction },
    onActivate: onInteraction,
  }));
}

test("T6 renders the project identity, current route, supplied availability and footer", () => {
  const markup = renderProject({
    id: "greenhouse", name: "Greenhouse", description: "Climate operations",
    items: [
      { id: "dashboard", label: "Dashboard", href: "#greenhouse", group: "Project pages", current: "page" },
      { id: "admin", label: "Administration", href: null, group: "Administration" },
    ],
  }, { open: true, pinned: false });

  assert.match(markup, /data-flyout="open"/);
  assert.doesNotMatch(markup, /data-pinned/);
  assert.match(markup, /aria-label="Greenhouse · Climate operations side menu"/);
  assert.match(markup, /nav-rail-project-mark">G</);
  assert.match(markup, /href="#greenhouse" aria-label="Dashboard" aria-current="page"/);
  assert.match(markup, /aria-label="Administration" data-footer="true"/);
  assert.match(markup, /<button[^>]*aria-label="Administration"[^>]*aria-disabled="true"/);
  assert.doesNotMatch(markup, /<a[^>]*aria-label="Administration"/);
});

test("T6 follows the supplied open and pin states and accepts a missing description", () => {
  const project = { id: "ridge", name: "Ridge", items: [] };
  const collapsed = renderProject(project, { open: false, pinned: false });
  assert.match(collapsed, /data-flyout="closed"/);
  assert.match(collapsed, /aria-expanded="false"[^>]*aria-label="Ridge side menu"/);
  assert.doesNotMatch(collapsed, /Keep menu open/);

  const pinned = renderProject(project, { open: false, pinned: true });
  assert.match(pinned, /data-flyout="open" data-pinned="true"/);
  assert.match(pinned, /aria-expanded="true"[^>]*aria-label="Ridge side menu"/);
  assert.match(pinned, /aria-label="Keep menu open" aria-pressed="true"/);
});
