// Check the public call signatures during pnpm typecheck without sending requests.
import type { createClient } from "../data/client";
import type { ProjectList, Session } from "../data/contract";

export function fixtures(api: ReturnType<typeof createClient>): [Promise<Session>, Promise<ProjectList>] {
  // @ts-expect-error Login requires a password.
  void api.login({ username: "demo" });
  // @ts-expect-error Page sizes are numbers.
  void api.listProjects({ page_size: "25" });
  return [api.login({ username: "demo", password: "synthetic" }), api.listProjects({ page_size: 25 })];
}
