// Verifies the G11 panel renders typed rows and states without invoking write callbacks.
import { URL } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { NotificationsView } = await import("../app/account/_notifications/notifications-view.tsx");
jsx.deregister();

const inert = () => assert.fail("Rendering must not invoke any callback");
const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const now = new Date("2026-12-18T14:00:00Z");
const alert = {
  id: 41, title: "Archive failed", body: "The target disk is full.",
  project_id: projectId, created_at: "2026-12-18T09:00:00Z", read: false,
  link: "/project/alerts/?project=" + projectId,
};

function render(overrides = {}) {
  return renderToStaticMarkup(createElement(NotificationsView, {
    titleId: "notifications-title", filter: "unread", projectId, now,
    page: { items: [alert], total_size: 1, next_page_token: "more" },
    projects: new Map([[projectId, "research"]]), loading: false, pending: false, markFailed: false,
    onFilter: inert, onRetry: inert, onMore: inert, onMarkRead: inert,
    ...overrides,
  }));
}

test("G11 renders the unread count, relative time, project and action links", () => {
  const markup = render();
  assert.match(markup, /Mark all read/);
  assert.match(markup, /aria-pressed="true"[^>]*><span[^>]*>Unread/);
  assert.match(markup, /notifications-count">1</);
  assert.match(markup, /data-unread="true"/);
  assert.match(markup, /href="\/project\/alerts\/\?project=[^"]+">Archive failed</);
  assert.match(markup, /dateTime="2026-12-18T09:00:00Z"[^>]*>5 h</);
  assert.match(markup, /The target disk is full\./);
  assert.match(markup, /Project · research/);
  assert.match(markup, /Load more/);
  assert.match(markup, /View all alerts/);
});

test("G11 follows changed rows and omits an external link", () => {
  const markup = render({
    filter: "all", projectId: undefined, page: { total_size: 1, items: [{
      id: 7, title: "Capacity recovered", body: "Two hosts are available.",
      created_at: "2026-12-18T13:30:00Z", read: true, link: "//example.invalid",
    }] },
  });
  assert.match(markup, /Capacity recovered/);
  assert.match(markup, /Two hosts are available\./);
  assert.match(markup, />30 min</);
  assert.match(markup, />Cluster</);
  assert.match(markup, /aria-disabled="true"[^>]*><span[^>]*>Mark all read/);
  assert.doesNotMatch(markup, /data-unread|research|Archive failed|example\.invalid|View all alerts/);
});

test("G11 distinguishes an empty result from loading and a retryable failure", () => {
  const empty = render({ page: { items: [], total_size: 0 }, filter: "all" });
  assert.match(empty, /No notifications yet\./);
  assert.match(empty, /aria-disabled="true"[^>]*><span[^>]*>Mark all read/);
  assert.match(render({ page: undefined, loading: true }), /Loading notifications…/);
  const failed = render({ page: undefined, failure: { title: "Couldn't load notifications.", instruction: "Retry." } });
  assert.match(failed, /Retry/);
  assert.doesNotMatch(failed, /No unread notifications/);
});
