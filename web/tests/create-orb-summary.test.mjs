// Checks the SSH draft projection and rendered summary without a browser.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { CreateOrbSummary } from "./app/project/orbs/create-orb-layout";
      import { resolveOrbSshDraft } from "./app/project/orbs/create-orb-network-access";
      const savedKeys = [{ id: "key-1", name: "workstation", owner: "you", fingerprint: "synthetic" }];
      export function render(sshDraft) {
        const draft = { sshMode: null, savedKeyIds: [], pastedKeys: "", passwordEnabled: false,
          sshPassword: "", ...sshDraft };
        const { sshSummary } = resolveOrbSshDraft(draft, savedKeys);
        return renderToStaticMarkup(<CreateOrbSummary projectName="test" values={{
          name: "compute-canary", image: "Debian", size: "2 vCPU · 4 GiB",
          rootDisk: "20 GiB · linked clone", network: "test / test-a", publicIp: "Off",
          node: "Automatic", ...sshSummary,
        }} />);
      }
    `,
    resolveDir: import.meta.dirname + "/..",
    loader: "tsx",
  },
  bundle: true, jsx: "automatic", format: "esm", loader: { ".css": "empty" }, write: false,
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("Orb summary shows only SSH password presence for a password-only draft", () => {
  const sshPassword = "synthetic-summary-password";
  const markup = render({ passwordEnabled: true, sshPassword });
  assert.match(markup, /<dt>SSH password<\/dt><dd>Set<\/dd>/);
  assert.doesNotMatch(markup, /SSH keys|Console password|synthetic-summary-password/);
  assert.match(render({ passwordEnabled: true, sshPassword: "short" }), /<dt>SSH password<\/dt><dd>Not set<\/dd>/);
});

test("Orb summary shows saved key names and tracks password presence independently", () => {
  const keyDraft = { sshMode: "saved", savedKeyIds: ["key-1"] };
  const keyOnly = render(keyDraft);
  assert.match(keyOnly, /<dt>SSH keys<\/dt><dd>workstation<\/dd>/);
  assert.match(keyOnly, /<dt>SSH password<\/dt><dd>Not set<\/dd>/);
  const combined = render({ ...keyDraft, passwordEnabled: true, sshPassword: "synthetic-summary-password" });
  assert.match(combined, /<dt>SSH keys<\/dt><dd>workstation<\/dd>/);
  assert.match(combined, /<dt>SSH password<\/dt><dd>Set<\/dd>/);
  assert.doesNotMatch(combined, /synthetic-summary-password/);
});
