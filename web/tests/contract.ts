// Check browser client signatures and HTTP fixtures against generated OpenAPI types.
import type { createClient } from "../data/client";
import type { ListProjectsInput, ListProjectsOutput, LoginInput, LoginOutput } from "../data/contract";

export const loginFixture = {
  input: { username: "demo", password: "synthetic" },
  output: {
    account: {
      id: "01234567-89ab-7def-8123-456789abcdef",
      kind: "local",
      username: "demo",
      display_name: "Demo User",
    },
    is_admin: false,
    auth: "session",
    expires_at: "2026-01-01T00:00:00Z",
  },
} satisfies { input: LoginInput; output: LoginOutput };

export const listProjectsFixture = {
  input: { page_size: 25 },
  output: {
    items: [{
      id: "89abcdef-0123-7456-89ab-cdef01234567",
      name: "demo-project",
      created_at: "2026-01-01T00:00:00Z",
      my_role: "viewer",
    }],
    total_size: 1,
  },
} satisfies { input: ListProjectsInput; output: ListProjectsOutput };

export function fixtures(api: ReturnType<typeof createClient>): [Promise<LoginOutput>, Promise<ListProjectsOutput>] {
  // @ts-expect-error Login requires a password.
  void api.login({ username: "demo" });
  // @ts-expect-error Page sizes are numbers.
  void api.listProjects({ page_size: "25" });
  return [api.login(loginFixture.input), api.listProjects(listProjectsFixture.input)];
}
