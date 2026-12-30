// Checks T15's initial render and the fixture owner's permission-dependent controls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("T15 starts closed and mounting Settings never invokes a callback", async () => {
  const jsx = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
      if (!url.endsWith(".tsx")) return nextLoad(url, context);
      const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
      return { format: "module", source: code, shortCircuit: true };
    },
  });
  const [{ UnsavedChanges }, { Button }, { SettingsFixture }] = await Promise.all([
    import("../components/feedback/unsaved-changes.tsx"),
    import("../components/ui/button.tsx"),
    import("./fixtures/unsaved-changes.tsx"),
  ]).finally(() => jsx.deregister());
  const inactive = () => assert.fail("Mounting must not invoke an action");
  const confirmation = renderToStaticMarkup(createElement(UnsavedChanges, {
    trigger: createElement(Button, null, "Overview"),
    changeDescription: "You changed the display name.",
    onLeave: inactive,
  }));
  assert.match(confirmation, /aria-haspopup="dialog" aria-expanded="false".*Overview/);
  assert.doesNotMatch(confirmation, /Leave without saving|Keep editing/);

  for (const [project, canEdit] of [
    [{ name: "ml", description: "Model training" }, true],
    [{ name: "research", description: "Telemetry" }, false],
  ]) {
    const settings = renderToStaticMarkup(createElement(SettingsFixture, {
      project, canEdit, destination: "Overview", onLeave: inactive, onSave: inactive,
    }));
    assert.match(settings, new RegExp(`value="${project.name}"`));
    assert.match(settings, new RegExp(`value="${project.description}"`));
    assert.equal(settings.includes("readOnly"), !canEdit);
    assert.doesNotMatch(settings, /aria-haspopup="dialog"|Leave without saving/);
  }
});
