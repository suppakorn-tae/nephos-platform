// Checks N24's rule impact, permissions and recovery markup from typed fixture inputs.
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
      import { RemoveRule, RemoveRuleAction } from "./app/project/security-groups/remove-rule";
      export { alternate, reference } from "./tests/fixtures/remove-rule";
      const unexpected = () => { throw new Error("N24 emitted a callback during render"); };
      export const render = props =>
        renderToStaticMarkup(<RemoveRule {...props} onRemove={unexpected} onCancel={unexpected} />);
      export const entry = props => renderToStaticMarkup(<RemoveRuleAction {...props} onReview={unexpected} />);
    `,
  },
  bundle: true, format: "esm", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const { render, entry, alternate, reference } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const input = (scope, rule = scope.rules.at(-1)) => ({ ...scope, rule, canRemove: true });
const confirm = html => html.match(/<button[^>]*data-variant="destructive"[^>]*>/)?.[0];

test("U21-N24 describes an ingress CIDR, an egress group and a rule without ports", () => {
  const ingress = render(input(reference));
  assert.match(ingress, /Remove the TCP 8080 rule\?/);
  assert.match(ingress, /Traffic from <code>10\.0\.1\.0\/24<\/code> to port 8080 will no longer be allowed by this rule\./);
  assert.match(ingress, /aria-label="Close"/);
  assert.match(ingress, />Cancel<\/span>/);
  assert.doesNotMatch(confirm(ingress), /aria-disabled/);

  const egress = render(input(alternate));
  assert.match(egress, /Remove the UDP 4000–4010 rule\?/);
  assert.match(egress, /Outbound traffic to backup-targets on ports 4000–4010 will no longer be allowed/);
  const noPorts = render(input(reference, { id: "rule-icmp", protocol: "icmp", direction: "ingress" }));
  assert.match(noPorts, /Remove the ICMP rule\?/);
  assert.match(noPorts, /Inbound traffic will no longer be allowed/);
});

test("U21-N24 requires permission and an ETag, and offers Retry only when supplied", () => {
  const props = input(alternate);
  const failure = { message: "Review the current group.", requestId: "request-24" };
  assert.match(entry(props), /aria-haspopup="dialog"/);
  assert.equal(entry({ ...props, canRemove: false }), "");
  for (const patch of [{ canRemove: false }, { etag: "" }, { pending: true }, { failure }]) {
    assert.match(confirm(render({ ...props, ...patch })), /aria-disabled="true"/);
  }
  const failed = render({ ...props, failure });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Review the current group\./);
  assert.match(failed, /Request ID <code>request-24<\/code>/);
  assert.doesNotMatch(failed, />Retry<\/span>/);
  assert.match(render({ ...props, failure: { ...failure, onRetry() {} } }), />Retry<\/span>/);
});
