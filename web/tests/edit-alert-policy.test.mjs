// Checks O22's initial render and owner-driven save and recovery controls.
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
      import { EditAlertPolicy } from "./app/project/monitoring/edit-alert-policy";
      const unexpected = () => { throw new Error("O22 emitted a callback during render"); };
      export const render = overrides => renderToStaticMarkup(<EditAlertPolicy
        projectId="project-build" projectName="Build"
        policy={{ id: "alert-memory", name: "Memory reserve", built_in: null, etag: '"rev-1"' }}
        current={{ metric: "memory", condition: "below", duration: "1800", appliesTo: "one" }}
        choices={{
          metric: [{ value: "memory", label: "Memory used" }],
          condition: [{ value: "below", label: "Below 35%" }],
          duration: [{ value: "1800", label: "30 minutes" }],
          appliesTo: [{ value: "one", label: "build-1" }],
        }}
        draft={{}} canEdit onDraftChange={unexpected} onRefresh={unexpected}
        onSave={unexpected} onClose={unexpected} {...overrides} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const save = html => html.match(/<button\b[^>]*type="submit"[^>]*>/)?.[0];

test("O22 renders the owner's current selections without submitting", () => {
  const html = render();
  for (const text of ["Project Build", "Memory reserve", "Memory used", "Below 35%", "30 minutes", "build-1"]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(save(html), /aria-disabled="true"/);
});

test("O22 retains the draft on rejection and requires a refresh after a stale write", () => {
  const draft = { name: "Build reserve" };
  const rejected = render({ draft, feedback: { kind: "rejected", instruction: "Choose a supported condition." } });
  assert.match(rejected, /value="Build reserve"/);
  assert.doesNotMatch(save(rejected), /aria-disabled/);
  const stale = render({ draft, feedback: { kind: "stale", instruction: "The policy changed.", requestId: "req-412" } });
  assert.match(stale, /value="Build reserve"/);
  assert.match(stale, /Refresh and review/);
  assert.match(stale, /req-412/);
  assert.match(save(stale), /aria-disabled="true"/);
  const reviewed = render({ draft, feedback: { kind: "review" } });
  assert.match(reviewed, /Saved value: Memory reserve/);
  assert.doesNotMatch(save(reviewed), /aria-disabled/);
});

test("O22 disables save without access or a current revision", () => {
  const draft = { name: "Build reserve" };
  const denied = render({ draft, canEdit: false, feedback: { kind: "stale", instruction: "The policy changed." } });
  assert.match(denied, /You need permission to edit this policy/);
  assert.doesNotMatch(denied, /Refresh and review/);
  assert.match(save(denied), /aria-disabled="true"/);
  const missingRevision = render({ draft, policy: { id: "alert-memory", name: "Memory reserve", built_in: null } });
  assert.match(missingRevision, /The policy revision is unavailable/);
  assert.match(save(missingRevision), /aria-disabled="true"/);
});
