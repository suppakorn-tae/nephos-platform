// Verifies N15's text, shared address scale and permission-dependent action.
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
      import { AddSubnet } from "./app/project/vpcs/add-subnet";
      import { rangeConflictData } from "./tests/fixtures/add-subnet";
      const unexpected = () => { throw new Error("N15 emitted a callback during render"); };
      export function render({ alternate, canEdit = true, unavailable = false } = {}) {
        const data = rangeConflictData[alternate ? "alternate" : "reference"];
        const subnet = unavailable ? { ...data.subnets[0], cidr: "" } : data.subnets[0];
        return renderToStaticMarkup(<AddSubnet vpc={data.vpc} draft={data.draft}
          conflict={{ subnet, onEditRange: canEdit ? unexpected : undefined }}
          onNameChange={unexpected} onCidrChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("U19-N15 renders the shared scale and preserves the reported context", () => {
  const html = render();
  assert.match(html, /Subnet range conflict<\/h2>/);
  assert.match(html, /role="alert".*Overlapping addresses/);
  assert.match(html, /10\.20\.1\.0\/25.*train-a.*10\.20\.1\.0\/24.*train-net/);
  assert.match(html, /All 128 requested addresses overlap/);
  assert.match(html, /256 addresses.*inset-inline-start:0%;inline-size:100%/);
  assert.match(html, /128 addresses.*inset-inline-start:0%;inline-size:50%/);
  assert.match(html, /10\.20\.1\.0<\/code>.*10\.20\.1\.128.*10\.20\.1\.255/);
  assert.match(html, />Close<\/span>.*>Edit subnet range<\/span>/);
  assert.doesNotMatch(html, /type="submit"|aria-disabled="true"/);
});

test("U19-N15 shows the contained subnet at its offset and respects denial", () => {
  const html = render({ alternate: true, canEdit: false });
  assert.match(html, /172\.22\.0\.0\/21.*edge-a.*172\.22\.4\.0\/22.*edge-cache/);
  assert.match(html, /1,024 of 2,048 requested addresses overlap/);
  assert.match(html, /1,024 addresses.*inset-inline-start:50%;inline-size:50%/);
  assert.match(html, /2,048 addresses.*inset-inline-start:0%;inline-size:100%/);
  assert.match(html, /permission to edit.*aria-disabled="true"[^>]*><span[^>]*>Edit subnet range/);
  assert.doesNotMatch(html, /train-net|10\.20\./);
});

test("U19-N15 preserves recovery when the range comparison is unavailable", () => {
  const html = render({ unavailable: true });
  assert.match(html, /Overlapping addresses.*Address comparison unavailable.*Edit subnet range/);
  assert.doesNotMatch(html, /add-subnet-range-track/);
});
