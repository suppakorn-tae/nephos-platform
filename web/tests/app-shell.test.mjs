// Checks the shared shell's markup, slot order and responsive styling contract.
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
const { AppShell } = await import("../components/app-shell.tsx");
jsx.deregister();

const slots = ["menu", "services", "project", "search", "cluster", "notifications", "help", "account"];
const controls = Object.fromEntries(slots.map(slot => [slot, createElement("button", null, slot)]));

test("the labelled banner places supplied slots, logo and extra in F6 order above the page", () => {
  const markup = renderToStaticMarkup(createElement(AppShell, {
    ...controls,
    logoHref: "/projects/",
    extra: createElement("a", { href: "/admin/overview/" }, "Administration"),
    children: createElement("main", null, "Page"),
  }));
  assert.equal([...markup.matchAll(/<header\b/g)].length, 1);
  assert.match(markup, /<header class="app-shell-bar" aria-label="Console">/);
  assert.match(markup, /<a class="app-shell-logo" href="\/projects\/" aria-label="Nephos home"><img src="\/nephos\.svg" width="88" height="20" alt=""\/><\/a>/);
  assert.ok(markup.indexOf('data-slot="menu"') < markup.indexOf('href="/projects/"'));
  assert.ok(markup.indexOf('href="/projects/"') < markup.indexOf('data-slot="services"'));
  assert.deepEqual([...markup.matchAll(/data-slot="(\w+)"/g)].map(match => match[1]), [...slots, "extra"]);
  assert.match(markup, /data-slot="extra"><a href="\/admin\/overview\/">Administration<\/a>/);
  assert.match(markup, /<\/header><main>Page<\/main>$/);
});

test("omitted slots render only the mark inside the banner", () => {
  const markup = renderToStaticMarkup(createElement(AppShell, { menu: null, extra: false }));
  assert.match(markup, /<\/header>$/);
  assert.doesNotMatch(markup, /data-slot=|app-shell-end|<button|<a /);
  // A surface without a logo target keeps the mark out of the keyboard order.
  assert.match(markup, /<span class="app-shell-logo"><img src="\/nephos\.svg" width="88" height="20" alt="Nephos"\/><\/span>/);
});

test("the same markup uses the document theme and exposes shrinkable project and search slots", () => {
  const shell = createElement(AppShell, { ...controls, logoHref: "/projects/" });
  const light = renderToStaticMarkup(createElement("html", { "data-theme": "light" }, createElement("body", null, shell)));
  const dark = renderToStaticMarkup(createElement("html", { "data-theme": "dark" }, createElement("body", null, shell)));
  assert.equal(light.replace('data-theme="light"', 'data-theme="dark"'), dark);
  assert.match(light, /class="app-shell-slot app-shell-project" data-slot="project"/);
  assert.match(light, /class="app-shell-slot app-shell-search" data-slot="search"/);

  const css = readFileSync(new URL("../components/app-shell.css", import.meta.url), "utf8");
  assert.match(css, /height: var\(--top-bar-height\)/);
  assert.match(css, /padding-inline: var\(--gutter\)/);
  assert.match(css, /background: var\(--header\)/);
  assert.match(css, /color: var\(--header-text\)/);
  assert.match(css, /background: var\(--header-control\)/);
  assert.match(css, /\.app-shell-slot[^{}]*\{ min-inline-size: 0; \}/);
  assert.match(css, /\.app-shell-search \{ flex: 1 1 0; \}/);
  assert.match(css, /@media \(max-width: 30rem\)[\s\S]+\.app-shell-project \.switcher > button/);
});
