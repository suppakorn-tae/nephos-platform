// Checks O7 rendering, permissions and rejection against synthetic values.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { CreateAlertPolicy } from "./app/project/monitoring/create-alert-policy";
      const unexpected = () => { throw new Error("O7 emitted a callback during render"); };
      const choices = {
        metric: [{ value: "disk.free", label: "Disk free" }], scope: [{ value: "build", label: "Build cache" }],
        aggregation: [{ value: "min", label: "Minimum" }], duration: [{ value: "1800", label: "30 minutes" }],
      };
      const condition = { metric: "disk.free", scope: "build", aggregation: "min",
        comparison: "below", threshold: "12.5", duration: "1800" };
      export const render = (overrides, change) => renderToStaticMarkup(<CreateAlertPolicy
        projectId="build" projectName="Builders" draft={{ name: "Disk reserve", condition: { ...condition, ...change } }}
        choices={choices} unit="GiB" preview={{ kind: "ready", wouldHaveTripped: 1 }} canCreate canPreview
        onDraftChange={unexpected} onPreview={unexpected} onCreate={unexpected} onClose={unexpected} {...overrides} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const submit = html => html.match(/<button\b[^>]*type="submit"[^>]*>/)?.[0];

test("U39-O7 renders the supplied draft and preview without emitting callbacks", () => {
  const html = render();
  for (const copy of ["Disk reserve", "Disk free", "Build cache", "Minimum", "Below", "12.5", "GiB",
    "30 minutes", "Would have tripped 1 time", "Bell, for every member of Builders"]) assert.ok(html.includes(copy), copy);
  assert.doesNotMatch(submit(html), /aria-disabled/);
});

test("U39-O7 gates actions independently and hides unauthorized preview data", () => {
  const viewer = render({ canCreate: false });
  assert.match(submit(viewer), /aria-disabled="true"/);
  assert.match(viewer, /Would have tripped 1 time/);
  const denied = render({ canPreview: false });
  assert.doesNotMatch(submit(denied), /aria-disabled/);
  assert.doesNotMatch(denied, /Would have tripped/);
  assert.match(submit(render({ pending: true })), /aria-busy="true"/);
});

test("U39-O7 keeps safe values on rejection and blocks submission with an unavailable condition", () => {
  const html = render({ rejection: { instruction: "Choose another metric.", requestId: "policy-422" } }, { metric: "retired" });
  assert.match(html, /policy-422/);
  assert.match(html, /value="Disk reserve"/);
  assert.match(html, /value="12.5"/);
  assert.match(html, /Choose an available value/);
  assert.match(submit(html), /aria-disabled="true"/);
  assert.match(submit(render({}, { threshold: "" })), /aria-disabled="true"/);
});
