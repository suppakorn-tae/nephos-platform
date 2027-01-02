// Check browser client signatures and HTTP fixtures against generated OpenAPI types.
import type { createClient } from "../data/client";
import type {
  AdminUser, ChangeMyPasswordInput, CreateOrbInput, CreateOrbOutput, CreateUserInput, FinishOidcInput,
  GetAuthConfigOutput, GetMeOutput, GetOrbInput, GetOrbOutput, GetOrbSshConfigOutput, ListOrbsOutput,
  GetSsoConfigOutput, ListMembersInput, ListMembersOutput, ListProjectsInput, ListProjectsOutput,
  ListUsersInput, ListUsersOutput, LoginInput, LoginOutput, PasswordReset, ResetUserPasswordInput,
  OpenOrbConsoleInput, OrbCreate, SetSsoConfigInput, UpdateMeInput, UpdateUserInput,
} from "../data/contract";

export const authConfigFixture = {
  cluster_name: "North Lab",
  sso: { enabled: true, button_label: "Sign in with North Lab SSO" },
  nephos_version: "0.2.0",
} satisfies GetAuthConfigOutput;

export const oidcCallbackFixture = { code: "fixture-code", state: "fixture-state" } satisfies FinishOidcInput;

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

export const ssoConfigFixture = {
  enabled: true,
  issuer: "https://idm.homelab.lan/oauth2/openid/nephos",
  client_id: "nephos",
  client_secret_set: true,
  button_label: "Sign in with Homelab SSO",
  etag: '"sso-config-1"',
} satisfies GetSsoConfigOutput;

export const ssoConfigUpdateFixture = {
  enabled: true,
  issuer: "https://idm.homelab.lan/oauth2/openid/nephos",
  client_id: "nephos",
  client_secret: "synthetic-secret",
  button_label: "Sign in with Homelab SSO",
  etag: '"sso-config-1"',
} satisfies SetSsoConfigInput;

export const adminUserFixture = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01",
  sign_in: { has_password: true, has_sso: false, sso_only: false },
  kind: "local",
  username: "tae",
  display_name: "Tae",
  is_admin: true,
  created_at: "2026-10-02T09:00:00Z",
  projects_created: 4,
  max_projects: 5,
  over_limit: false,
  last_sign_in_at: "2026-12-26T07:02:00Z",
} satisfies AdminUser;

export const listUsersFixture = {
  input: { page_size: 25, q: "mai", kind: "sso" },
  output: { items: [adminUserFixture], total_size: 1 },
} satisfies { input: ListUsersInput; output: ListUsersOutput };

export const listMembersFixture = {
  input: { project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", page_size: 25, role: "viewer" },
  output: {
    items: [{
      account: { id: adminUserFixture.id, kind: "local", username: "tae", display_name: "Tae" },
      role: "owner",
      added_at: "2026-10-02T09:00:00Z",
      last_active_at: "2026-12-26T09:00:00Z",
    }],
    total_size: 1,
  },
} satisfies { input: ListMembersInput; output: ListMembersOutput };

export const createUserFixture = {
  input: {
    idempotency_key: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10",
    username: "pim",
    display_name: "Pim",
    password: "synthetic-password-1",
    is_admin: false,
    max_projects: null,
  },
} satisfies { input: CreateUserInput };

export const updateUserFixture = {
  input: { user: adminUserFixture.id, etag: "\"user-1\"", disabled: true },
} satisfies { input: UpdateUserInput };

export const resetUserPasswordFixture = {
  input: { user: adminUserFixture.id, new_password: "synthetic-password-2" },
} satisfies { input: ResetUserPasswordInput };

export const passwordResetFixture = {
  new_password: "synthetic-password-2",
} satisfies PasswordReset;

export const meFixture = {
  account: {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01",
    sign_in: { has_password: true, has_sso: false, sso_only: false },
    kind: "local",
    username: "tae",
    display_name: "Tae",
    email: "tae@homelab.lan",
    is_admin: true,
    time_zone: "Asia/Bangkok",
    created_at: "2026-10-02T09:00:00Z",
    last_sign_in_at: "2026-12-26T09:00:00Z",
  },
  project_limit: { max_projects: 5, created_projects: 4, over_limit: false },
  can_create_projects: true,
} satisfies GetMeOutput;

export const updateMeFixture = {
  input: { etag: '"me-1"', email: "tae@homelab.lan", time_zone: "Asia/Bangkok" },
} satisfies { input: UpdateMeInput };

export const changeMyPasswordFixture = {
  input: { current_password: "synthetic-current", new_password: "synthetic-password-1" },
} satisfies { input: ChangeMyPasswordInput };

export const firstPasswordFixture = {
  first_password: true, new_password: "synthetic-password-1",
} satisfies ChangeMyPasswordInput;

const orbCreateBase = {
  project: "00000000-0000-7000-8000-000000000001",
  image_id: "00000000-0000-7000-8000-000000000002",
  size: { millivcpu: 2000, ram_mib: 512 },
};

export const orbCreateFixtures = [
  { ...orbCreateBase, ssh: { generate: true } },
  { ...orbCreateBase, ssh: { password: "synthetic-password" } },
  { ...orbCreateBase, ssh: { key_ids: [orbCreateBase.image_id], password: "synthetic-password" } },
] satisfies CreateOrbInput[];

export const orbPlacementFixture = {
  fits: true, violations: [], candidate_nodes: [],
} satisfies CreateOrbOutput;

export const orbScopeFixture = {
  project: orbCreateBase.project, orb: "00000000-0000-7000-8000-000000000003",
} satisfies GetOrbInput;

const legacyOrb = {
  id: orbScopeFixture.orb,
  project_id: orbScopeFixture.project,
  kind: "orb",
  name: "fixture-orb",
  state: "running",
  desired_power: "running",
  millivcpu: 2000,
  ram_mib: 512,
  home_node: { id: "00000000-0000-7000-8000-000000000004", name: "fixture-node" },
  generation: 1,
  created_at: "2026-01-01T00:00:00Z",
  volumes: [],
  etag: '"orb-v1"',
} satisfies GetOrbOutput;

export const orbListFixture = {
  items: [legacyOrb, {
    ...legacyOrb, id: "00000000-0000-7000-8000-000000000005",
    has_ssh_password: true, console_autologin: false,
  }],
  total_size: 2,
} satisfies ListOrbsOutput;

export const orbSshConfigFixture = "Host fixture-orb\n    HostName 192.0.2.10\n    User fixture-user\n" satisfies GetOrbSshConfigOutput;
export const orbConsoleFixture = { ...orbScopeFixture, read_only: true } satisfies OpenOrbConsoleInput;

export function invalidOrbFixtures() {
  // @ts-expect-error Creating an Orb requires an SSH block.
  const missingSsh: CreateOrbInput = orbCreateBase;
  // @ts-expect-error An empty SSH block supplies no credential.
  const emptySsh: OrbCreate["ssh"] = {};
  // @ts-expect-error The only nonempty key selection cannot be an empty list.
  const emptyKeys: OrbCreate["ssh"] = { key_ids: [] };
  // @ts-expect-error generate: false does not provision a key.
  const noGenerate: OrbCreate["ssh"] = { generate: false };
  // @ts-expect-error Console passwords are retired.
  const retired: CreateOrbInput = { ...orbCreateBase, ssh: { generate: true }, console_password: "synthetic" };
  // @ts-expect-error Orb reads only expose password presence.
  const leaked: GetOrbOutput = { ...legacyOrb, ssh_password: "synthetic" };
  const { etag: _etag, ...untaggedOrb } = legacyOrb;
  // @ts-expect-error An Orb detail response requires an ETag.
  const missingGetTag: GetOrbOutput = untaggedOrb;
  // @ts-expect-error An Orb list item requires an ETag.
  const missingListTag: ListOrbsOutput = { items: [untaggedOrb], total_size: 1 };
  return [missingSsh, emptySsh, emptyKeys, noGenerate, retired, leaked, missingGetTag, missingListTag];
}

export function fixtures(api: ReturnType<typeof createClient>): [Promise<LoginOutput>, Promise<ListProjectsOutput>] {
  // @ts-expect-error Initial setup and password change require different proofs.
  void api.changeMyPassword({ ...firstPasswordFixture, current_password: "synthetic-current" });
  // @ts-expect-error A new password alone is insufficient.
  void api.changeMyPassword({ new_password: "synthetic-password-1" });
  // @ts-expect-error Login requires a password.
  void api.login({ username: "demo" });
  // @ts-expect-error Page sizes are numbers.
  void api.listProjects({ page_size: "25" });
  return [api.login(loginFixture.input), api.listProjects(listProjectsFixture.input)];
}
