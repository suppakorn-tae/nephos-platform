// Only this development entry point serves synthetic API responses.
import { createServer } from "node:http";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import next from "next";
import { operations } from "../data/contract.ts";
import { directory, session } from "./projects.mjs";

const hostname = "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const app = next({ dev: true, webpack: true, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
createServer(async (req, res) => {
  const url = new URL(req.url, `http://${hostname}:${port}`);
  if (!url.pathname.startsWith("/api/")) return handle(req, res);
  const scenario = new URL(req.headers.referer || url.origin).searchParams.get("mock");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === operations.getMe.method && url.pathname === operations.getMe.url) {
    return res.end(JSON.stringify({
      account: { ...session.account, is_admin: false, created_at: "2025-01-01T00:00:00Z" },
      project_limit: { max_projects: 5, created_projects: scenario === "empty" ? 0 : 4, over_limit: false },
      can_create_projects: true,
    }));
  }
  if (req.method === operations.getSession.method && url.pathname === operations.getSession.url) return res.end(JSON.stringify(session));
  if (req.method === operations.listProjects.method && url.pathname === operations.listProjects.url) {
    if (scenario === "slow") await delay(3000);
    if (scenario !== "error") return res.end(JSON.stringify(directory(url.searchParams, scenario)));
    res.statusCode = 503;
  } else res.statusCode = 404;
  res.end("{}");
}).listen(port, hostname, () => process.stdout.write(`Mock dashboard http://${hostname}:${port}/projects/\n`));
