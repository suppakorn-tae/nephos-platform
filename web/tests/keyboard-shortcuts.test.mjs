// Checks T16's initial state and the active shell's inputs without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("T16 starts closed with the current shell and permission and emits no actions on mount", async () => {
  const jsx = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "../../components/ui/button" && context.parentURL?.endsWith("/help-menu.tsx")) {
        return nextResolve(`${specifier}.tsx`, context);
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
      if (!url.endsWith(".tsx")) return nextLoad(url, context);
      const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
      return { format: "module", source: code, shortCircuit: true };
    },
  });
  const { ShortcutsFixture } = await import("./fixtures/keyboard-shortcuts.tsx").finally(() => jsx.deregister());
  const inactive = () => assert.fail("Mounting must not invoke an action");

  for (const [project, name, canCreate] of [["ml", "dev-1", true], ["research", "sensor", false]]) {
    const html = renderToStaticMarkup(createElement(ShortcutsFixture, {
      session: { account: { display_name: name } },
      project, resources: [{ name, address: "10.0.1.21", running: canCreate }],
      searchKey: "/", canCreate, onOpenChange: inactive, onCreate: inactive,
    }));
    assert.match(html, new RegExp(`aria-label="Help, ${name}" aria-expanded="false"`));
    assert.match(html, new RegExp(`>${project}</span>`));
    assert.match(html, new RegExp(`<td>${name}</td>`));
    assert.equal(html.includes("Create Orb"), canCreate);
    assert.doesNotMatch(html, /role="dialog"|Show this list/);
  }
});
