// Verifies the server-rendered theme bootstrap and the shared light/dark token contract.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const cssUrl = new URL("../app/dashboard.css", import.meta.url);

await swc.loadBindings();
const jsx = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "../components/feedback/toast" || specifier === "../ui/button") {
      return nextResolve(specifier + ".tsx", context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === cssUrl.href) return { format: "module", source: "", shortCircuit: true };
    if (!/\.([jt])sx$/.test(url)) return nextLoad(url, context);
    const parser = url.endsWith(".tsx") ? { syntax: "typescript", tsx: true } : { syntax: "ecmascript", jsx: true };
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { default: RootLayout } = await import("../app/layout.jsx");
jsx.deregister();

test("invalid stored themes use the system palette before hydration and shared styles support both schemes", () => {
  const markup = renderToStaticMarkup(createElement(RootLayout, {
    children: createElement("main", null, "Dashboard"),
  }));
  const head = markup.match(/<head>([\s\S]*?)<\/head><body>/)?.[1];
  const bootstrap = head?.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(bootstrap, "render a synchronous theme bootstrap in the document head");
  assert.doesNotMatch(markup.match(/<html[^>]*>/)[0], /data-theme=/);

  for (const [stored, override] of [
    [null, undefined], ["system", undefined], ["dark ", undefined], ['"light"', undefined],
    ["unexpected", undefined], ["light", "light"], ["dark", "dark"],
    [new Error("Storage blocked"), undefined],
  ]) {
    const dataset = {};
    const reads = [];
    runInNewContext(bootstrap, {
      document: { documentElement: { dataset } },
      localStorage: {
        getItem(key) {
          reads.push(key);
          if (stored instanceof Error) throw stored;
          return stored;
        },
      },
    });
    assert.deepEqual(reads, ["nephos.theme"]);
    assert.equal(dataset.theme, override);
  }

  const css = readFileSync(cssUrl, "utf8");
  assert.match(css, /:root\s*\{\s*color-scheme: light dark;/);
  for (const scheme of ["light", "dark"]) {
    assert.ok(css.includes(`:root[data-theme="${scheme}"] { color-scheme: ${scheme}; }`));
  }
  for (const token of [
    "canvas", "surface", "control-border", "focus", "accent", "accent-text", "accent-tint",
    ...["info", "success", "warning", "danger"].flatMap(tone => [tone + "-text", tone + "-tint"]),
  ]) {
    assert.match(css, new RegExp(`--${token}: light-dark\\(#[\\da-f]+, #[\\da-f]+\\);`), token);
    assert.ok(css.includes(`--color-${token}: var(--${token});`), `Tailwind mapping for ${token}`);
  }
  assert.match(css, /\.dashboard-button[^{}]*\{[^}]*border: 1px solid var\(--control-border\)/);
  assert.match(css, /\.form-field-control\s*\{[^}]*border: 1px solid var\(--control-border\)/);
  assert.match(css, /\.validation-message\[role="alert"\]\s*\{[^}]*background: var\(--danger-tint\)/);
  for (const [selector, tone] of [
    [".read-error", "danger"],
    [".status-badge", "info"],
    ['.status-badge[data-variant="shared"]', "success"],
    [".toast", "info"],
    ['.toast[data-tone="success"]', "success"],
    ['.toast[data-tone="error"]', "danger"],
    ['.toast[data-tone="warning"]', "warning"],
  ]) {
    const declarations = css.match(new RegExp(`${RegExp.escape(selector)}\\s*\\{([^}]*)\\}`))?.[1];
    assert.ok(declarations?.includes(`color: var(--${tone}-text);`), selector);
    assert.ok(declarations.includes(`background: var(--${tone}-tint);`), selector);
  }
});
