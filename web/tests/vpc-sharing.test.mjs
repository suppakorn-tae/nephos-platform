// Checks U20-N5's props and render-only contract with two sets of VPC data.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { VpcSharing } from "./app/project/vpcs/vpc-sharing";
      export { referenceSharing, alternateSharing, candidates } from "./tests/fixtures/vpc-sharing";
      export const unexpected = () => { throw new Error("N5 emitted a callback during render"); };
      export const render = props => renderToStaticMarkup(<VpcSharing {...props} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceSharing, alternateSharing, candidates, unexpected } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U20-N5 renders share data, allowed actions and the owner's controlled draft", () => {
  const html = render({
    ...referenceSharing,
    shares: referenceSharing.shares.map(share => ({ ...share, onUnshare: unexpected })),
    onOpenShare: unexpected,
    editor: {
      projects: candidates, projectId: candidates[0].id, onProjectChange: unexpected,
      onShare: unexpected, onCancel: unexpected,
    },
  });
  assert.match(html, /Shared with <span>\(1\)<\/span>/);
  assert.match(html, /ml keeps the range/);
  assert.match(html, /role="rowheader">course-sen201/);
  assert.match(html, /Their Orbs here<\/span>3<\/td>/);
  assert.match(html, /1 Dec 2026<\/time> by Tae/);
  assert.match(html, /Share with project/);
  assert.match(html, /Remove sharing with course-sen201/);
  assert.match(html, /<dialog[^>]+aria-labelledby=.*aria-describedby=/);
  assert.match(html, /Share train-net/);
  assert.match(html, /value="[^"]+"><span[^>]*>lab<\/span>/);
  assert.match(html, /lab can place Orbs in every subnet of train-net\. Only ml can add subnets/);
  assert.match(html, /aria-label="Close"/);
});

test("U20-N5 follows alternate data, permissions and missing values", () => {
  const html = render(alternateSharing);
  assert.match(html, /edge keeps the range/);
  assert.match(html, /research-systems-consumer-west/);
  assert.match(html, /Their Orbs here<\/span>Unavailable<\/td>/);
  assert.match(html, /18 Dec 2026<\/time><\/td>/);
  assert.doesNotMatch(html, /Share with project|Remove sharing|<dialog|course-sen201| by Tae/);

  const empty = render({ ...alternateSharing, shares: [] });
  assert.match(empty, /Shared with <span>\(0\)<\/span>/);
  assert.match(empty, /hasn’t been shared/);
});

test("U20-N5 disables submission when the draft's project is no longer available", () => {
  const html = render({
    ...alternateSharing,
    editor: {
      projects: [], projectId: candidates[0].id, onProjectChange: unexpected,
      onShare: unexpected, onCancel: unexpected, error: "Choose an eligible project.",
    },
  });
  assert.match(html, /<button[^>]*role="combobox"[^>]+disabled=""/);
  assert.match(html, /No eligible projects/);
  assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
  assert.match(html, /role="alert">Choose an eligible project/);
  assert.doesNotMatch(html, />lab<|lab can place Orbs/);
});
