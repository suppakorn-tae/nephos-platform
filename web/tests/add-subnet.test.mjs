// Checks the U19-N14 drawer typed inputs, failure rendering and render safety.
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
      import { AddSubnet } from "./app/project/vpcs/add-subnet";
      export { referenceData, alternateData } from "./tests/fixtures/add-subnet";
      const unexpected = () => { throw new Error("N14 emitted a callback during render"); };
      export function render({ vpc, draft, failure }) {
        return renderToStaticMarkup(<AddSubnet vpc={vpc} draft={draft} failure={failure}
          onNameChange={unexpected} onCidrChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceData, alternateData } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U19-N14 renders the VPC, the owner draft and the exit controls from typed props", () => {
  const html = render({ vpc: referenceData.vpc, draft: referenceData.draft });
  assert.ok(html.startsWith("<dialog"));
  assert.ok(html.includes("aria-labelledby=") && html.includes("aria-describedby="));
  assert.ok(html.includes(">Add subnet</h2>"));
  assert.ok(html.includes("Networking / Add subnet"));
  assert.ok(html.includes("<dt>VPC</dt><dd>train-net · <code>10.20.0.0/16</code></dd>"));
  assert.ok(html.includes(">Name</label>") && html.includes(">Range</label>"));
  assert.ok(html.includes('value="subnet-20260731-1950"'));
  assert.ok(html.includes('class="form-field-control add-subnet-cidr"'));
  assert.ok(html.includes('value="10.20.3.0/24"'));
  assert.ok(html.includes("Use a range inside train-net that does not overlap another subnet."));
  assert.ok(html.includes('aria-label="Close add subnet"'));
  assert.ok(html.includes(">Cancel</span>"));
  assert.ok(html.includes('type="submit"') && html.includes(">Add subnet</span>"));
  assert.ok(!html.includes('role="alert"'));
});

test("U19-N14 shows owner rejections and follows changed VPC and draft values", () => {
  const html = render({
    vpc: referenceData.vpc, draft: referenceData.draft,
    failure: ["10.20.3.0/24 overlaps train-a 10.20.1.0/24. Choose an unused range."],
  });
  assert.ok(html.includes('role="alert"') && html.includes("overlaps train-a"));
  assert.ok(html.includes('value="subnet-20260731-1950"'));

  const other = render({ vpc: alternateData.vpc, draft: alternateData.draft });
  assert.ok(other.includes("<dt>VPC</dt><dd>edge-cache · <code>172.22.0.0/20</code></dd>"));
  assert.ok(other.includes('value="edge-feeder"'));
  assert.ok(other.includes('value="172.22.4.0/22"'));
  assert.ok(other.includes("Use a range inside edge-cache that does not overlap another subnet."));
  assert.ok(!other.includes("train-net") && !other.includes("10.20."));
});
