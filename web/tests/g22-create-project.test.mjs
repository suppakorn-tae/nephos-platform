// Exercises the G22 create-project drawer rendering with typed fixtures and inert callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { CreateProjectView } = await import("../app/projects/create-project-view.tsx");
jsx.deregister();

const inert = () => assert.fail("Rendering G22 must not perform an action");

function render(props = {}) {
  return renderToStaticMarkup(createElement(CreateProjectView, {
    createdProjects: 4, maxProjects: 5, existingNames: ["ml", "web"],
    pending: false, failure: null, onCancel: inert, onSubmit: inert,
    ...props,
  }));
}

const duplicate = "You already have a project named ml. Choose a different name.";

test("the drawer renders its header, limit copy, labeled fields and footer actions", () => {
  const markup = render();
  assert.match(markup, /<h2[^>]*>Create project<\/h2>/);
  assert.match(markup, /You become its owner\. You have created 4 of 5\./);
  assert.match(markup, /<label[^>]*for="create-project-name"[^>]*>Project name<\/label>/);
  assert.match(markup, /<label[^>]*for="create-project-description"[^>]*><span>Description <span class="create-project-optional">optional<\/span><\/span><\/label>/);
  assert.match(markup, /<input[^>]*id="create-project-name"/);
  assert.match(markup, /<input[^>]*id="create-project-description"/);
  assert.match(markup, /<span class="button-label"[^>]*>Cancel<\/span>/);
  // The primary action starts unavailable while the draft is empty.
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*data-variant="primary"/);
  assert.match(markup, /<span class="button-label"[^>]*>Create project<\/span>/);
  assert.doesNotMatch(markup, new RegExp(duplicate, "u"));
});

test("the limit copy follows createdProjects and maxProjects inputs", () => {
  assert.match(render({ createdProjects: 0 }), /You have created 0 of 5\./);
  assert.match(render({ createdProjects: 4, maxProjects: null }), /You have created 4\./);
  const withoutTotal = render({ createdProjects: 4, maxProjects: null });
  assert.doesNotMatch(withoutTotal, /of 5/);
  assert.match(render({ createdProjects: 5, maxProjects: 5 }), /You have created 5 of 5\./);
});

test("owner form messages render as an alert beside the fields", () => {
  const markup = render({
    failure: { messages: ["Project creation is temporarily unavailable. Try again shortly."] },
  });
  assert.match(markup, /role="alert"/);
  assert.match(markup, /Project creation is temporarily unavailable\. Try again shortly\./);
});

test("owner name messages wait for the draft they explain", () => {
  // A rejection stays hidden until the draft still carries the submitted name, so editing a
  // rejected name clears the stale conflict without another write.
  const markup = render({ failure: { name: [duplicate] } });
  assert.doesNotMatch(markup, new RegExp(duplicate, "u"));
});

test("pending swaps the primary label and disables Cancel", () => {
  const markup = render({ pending: true });
  assert.match(markup, /<span class="button-pending"[^>]*>Creating…<\/span>/);
  assert.match(markup, /aria-busy="true"/);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*>[\s\S]*?Cancel/);
});
