// Checks N29's static entry action against owner-provided addresses and permissions.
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
      import { ReleaseAddress } from "./app/project/public-ips/release-address";
      export { reference, alternate } from "./tests/fixtures/release-address";
      const unexpected = () => { throw new Error("N29 emitted a callback during render"); };
      export function render(publicIp, canRelease) {
        return renderToStaticMarkup(<ReleaseAddress projectName="fixture" publicIp={publicIp}
          canRelease={canRelease} open={false} onReview={unexpected} onRelease={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, reference, alternate } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("N29 names the entry action for the reviewed allocation and starts closed", () => {
  const first = render(reference, true);
  const second = render(alternate, true);
  assert.match(first, /<button(?=[^>]*aria-label="Release 10\.10\.40\.113")(?=[^>]*aria-haspopup="dialog")(?=[^>]*aria-expanded="false")/);
  assert.match(second, /aria-label="Release 192\.0\.2\.40"/);
  assert.doesNotMatch(second, /10\.10\.40\.113|role="alertdialog"/);
});

test("N29 hides the entry action for a viewer", () => {
  assert.equal(render(alternate, false), "");
});
