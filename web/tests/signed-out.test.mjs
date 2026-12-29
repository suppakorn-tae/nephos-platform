// Verifies T13 markup and G1 return destination validation.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL, URLSearchParams } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { signInDestination } from "../app/sign-in/return-destination.ts";

const origin = "http://t13.test";

test("G1 accepts root-relative dashboard destinations and preserves their query", () => {
  const destination = value => signInDestination({ origin, search: new URLSearchParams({ return_to: value }).toString() });
  for (const value of ["/project/overview/?project=fixture&filter=a%2Fb&tag=x+y&tag=z",
    "/account/profile/", "/admin/sign-in/", "/projects/?filter=active"]) {
    assert.equal(destination(value), value);
  }
  assert.equal(destination("/projects?filter=active"), "/projects/?filter=active");
  for (const value of ["", "https://elsewhere.invalid/", `${origin}/projects/`, "//elsewhere.invalid/",
    "/\\elsewhere.invalid/", "/%2Felsewhere.invalid/", "/project/../sign-in/", "/project/%2e%2e/api/",
    "/project/overview/\n", "/project/nonexistent/", "/project/sparks/", "/sign-in/?return_to=/projects/",
    "/api/v1/auth/logout", "javascript:void(0)"]) {
    assert.equal(destination(value), "/projects/", value);
  }
  assert.equal(signInDestination({ origin, search: "" }), "/projects/");
});

test("T13 describes the recovery and renders two explicit controls without invoking the owner", async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../components/feedback/signed-out.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
    loader: { ".css": "empty" }, packages: "external",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const markup = renderToStaticMarkup(createElement(module.exports.SignedOut, {
    onSignIn: () => assert.fail("Rendering cannot sign in or navigate"),
  }));
  assert.match(markup, /<dialog[^>]*aria-labelledby="([^"]+)" aria-describedby="([^"]+)".*<h2 id="\1">You’ve been signed out<\/h2>.*<p id="\2">Your session ended/);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, /data-variant="primary".*Sign in again/);
  assert.equal(markup.match(/<button /g)?.length, 2);
});
