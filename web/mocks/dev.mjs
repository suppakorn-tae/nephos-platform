// Only this development entry point serves synthetic API responses.
import { createServer } from "node:http";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import next from "next";
import { dashboardData, matchOperation } from "./dashboard.mjs";
import { launcher } from "./routes.mjs";

const hostname = "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const app = next({ dev: true, webpack: true, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
createServer(async (req, res) => {
  const url = new URL(req.url, `http://${hostname}:${port}`);
  if (url.pathname === "/mock/") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(launcher(url.searchParams.get("mock")));
  }
  if (!url.pathname.startsWith("/api/")) return handle(req, res);
  const scenario = URL.parse(req.headers.referer || url.origin)?.searchParams.get("mock");
  const { name, project, orb } = matchOperation(req.method, url.pathname);
  res.setHeader("Cache-Control", "no-store");
  if (name === "streamEvents") {
    res.setHeader("Content-Type", "text/event-stream");
    res.write(": connected\n\n");
    return;
  }
  res.setHeader("Content-Type", "application/json");
  if (name === "logout") return res.writeHead(204).end();
  const data = dashboardData(url.searchParams, scenario, project, orb);
  if (!Object.hasOwn(data, name)) return res.writeHead(404).end("{}");
  if (!["getSession", "login", "getAuthConfig"].includes(name)) {
    if (scenario === "slow") await delay(1800);
    if (scenario === "error") return res.writeHead(503).end("{}");
  }
  if (name === "getOrbSshConfig") {
    res.setHeader("Content-Type", "text/plain");
    return res.end(data[name]);
  }
  res.setHeader("ETag", data[name]?.etag ?? '"mock-1"');
  return res.end(JSON.stringify(data[name]));
}).listen(port, hostname, () => process.stdout.write(`Mock dashboard http://${hostname}:${port}/mock/\n`));
