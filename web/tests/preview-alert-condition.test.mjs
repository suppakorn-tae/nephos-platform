// Checks the preview projection without a browser or an API client.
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
      import { PreviewAlertCondition } from "./app/project/monitoring/preview-alert-condition";
      export const render = (state, overrides) => renderToStaticMarkup(<PreviewAlertCondition
        projectName="Build" policyName="Memory reserve"
        condition={{ comparison: "below", threshold: 35, duration_s: 1800 }}
        unit="%" state={state} canPreview onClose={() => { throw new Error("Unexpected callback"); }}
        {...overrides} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const sample = { target: "build-1", latestValue: 32 };

test("O23 compares the verified duration to the required duration in seconds", () => {
  const ready = elapsedSeconds => render({
    kind: "ready", ...sample, evaluation: { kind: "continuous", elapsedSeconds },
  });
  const short = ready(1799);
  assert.match(short, /Below 35% for 30 minutes/);
  assert.match(short, /29 min 59 sec below 35%/);
  assert.match(short, /1 sec more needed/);
  assert.match(short, /too short/);
  for (const seconds of [1800, 1860]) {
    assert.match(ready(seconds), /The condition meets the required duration/);
  }
});

test("O23 hides elapsed time for gaps and unconfirmed evaluation rules", () => {
  for (const kind of ["gap", "unknown"]) {
    const html = render({ kind: "ready", ...sample, evaluation: { kind } });
    assert.match(html, /32%/);
    assert.match(html, /Elapsed time is unavailable/);
    assert.doesNotMatch(html, /Time below limit|more needed|breach-progress/);
  }
  const clear = render({ kind: "ready", target: "build-1", latestValue: 35, evaluation: { kind: "clear" } });
  assert.match(clear, /The threshold is not breached/);
  assert.doesNotMatch(clear, /breach-progress/);
});

test("O23 keeps the reviewed condition on failure and hides scoped data on denial", () => {
  const rejected = render({ kind: "failed", instruction: "Try again later.", requestId: "req-preview" });
  assert.match(rejected, /Below 35% for 30 minutes/);
  assert.match(rejected, /req-preview/);
  assert.doesNotMatch(rejected, /Latest sample|breach-progress/);
  const denied = render({ kind: "ready", ...sample, evaluation: { kind: "continuous", elapsedSeconds: 900 } },
    { canPreview: false });
  assert.match(denied, /You need permission to preview this policy/);
  assert.doesNotMatch(denied, /Memory reserve|build-1|32%|breach-progress/);
});
