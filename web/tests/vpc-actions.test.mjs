// Verifies U19-N13's permitted controls and that rendering emits no review request.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from "react-dom/server";
      import { VpcsView } from "./app/project/vpcs/vpcs-view";
      import { vpcActionList } from "./tests/fixtures/vpc-actions";
      export const render = (alternate, onReviewDelete) =>
        renderToStaticMarkup(<VpcsView projectName="test" state={vpcActionList(alternate, onReviewDelete, onReviewDelete)} />);
    `,
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
  },
  bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const fixture = { exports: {} };
compileFunction(outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
const { render } = fixture.exports;

test("N13 renders a closed disclosure only for rows with a review command", () => {
  const unexpectedAction = () => assert.fail("Rendering must not emit an action");
  const reference = render(false, unexpectedAction);
  assert.match(reference, /Actions for train-net/);
  assert.match(reference, /10\.20\.0\.0\/16/);
  assert.doesNotMatch(reference, /Actions for dns-shared/);

  const alternate = render(true, unexpectedAction);
  assert.match(alternate, /Actions for camera/);
  assert.match(alternate, /172\.26\.128\.0\/17/);
  assert.doesNotMatch(alternate, /Actions for gateway|Actions for archive|train-net/);
  assert.equal([...alternate.matchAll(/Delete VPC/g)].length, 1);
  assert.doesNotMatch(alternate, /data-slot="collapsible"[^>]*data-state="open"|aria-expanded="true"/);
});
