// Owns same-origin JSON requests, cancellation and response checks for the static dashboard.
import { operations } from "./contract.ts";
import type {
  AdminProject, AdminUser, ChangeMyPasswordInput, ChangeMyPasswordOutput, CreateUserInput, CreateUserOutput,
  DeleteUserInput, DeleteUserOutput, GetAuthConfigOutput, GetMeOutput, GetQuotaDefaultsOutput, GetSessionOutput,
  GetSettingsOutput, GetSsoConfigOutput, ListAllProjectsInput, ListAllProjectsOutput, ListUsersInput, ListUsersOutput,
  LoginInput, LoginOutput, ListProjectsInput, ListProjectsOutput, LogoutOutput, Me, QuotaDefaults,
  ResetUserPasswordInput, ResetUserPasswordOutput, SetQuotaDefaultsInput, SetQuotaDefaultsOutput, SetSsoConfigInput,
  Settings, StartOidcInput, UpdateMeInput, UpdateMeOutput, UpdateSettingsInput, UpdateSettingsOutput, UpdateUserInput,
  UpdateUserOutput,
} from "./contract.ts";

// The displayable fields projected from a Problem violation.
export type FieldViolation = { field?: string; message: string };

export class ApiError extends Error {
  readonly status: number;

  readonly requestId?: string;

  readonly violations: readonly FieldViolation[];

  constructor(status: number, requestId?: string, violations: readonly FieldViolation[] = []) {
    super(status ? `Request failed (HTTP ${status})` : "Invalid response");
    this.status = status;
    this.requestId = requestId;
    this.violations = violations;
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function validId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function timestamp(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isPage(value: unknown): value is ListProjectsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every((p: unknown) => object(p) && validId(p.id)
      && typeof p.name === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(p.name)
      && timestamp(p.created_at)
      && (p.my_role == null || ["owner", "member", "viewer"].some(role => p.my_role === role))
      && (p.description == null || typeof p.description === "string")
      && (p.etag === undefined || typeof p.etag === "string")
      && (p.created_by == null || (object(p.created_by) && validId(p.created_by.id)
        && typeof p.created_by.name === "string")));
}

function isAdminUser(value: unknown): value is AdminUser {
  if (!hasAccountIdentity(value)) return false;
  const { projects_created, max_projects, over_limit } = value as Record<string, unknown>;
  return (projects_created === undefined || (typeof projects_created === "number"
    && Number.isSafeInteger(projects_created) && projects_created >= 0))
    && (max_projects === undefined || max_projects === null || (typeof max_projects === "number"
      && Number.isSafeInteger(max_projects) && max_projects >= 0))
    && (over_limit === undefined || typeof over_limit === "boolean");
}

function isUserList(value: unknown): value is ListUsersOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(item => isAdminUser(item));
}

// Cluster settings and default quotas carry a nullable cap per field plus their etag.
function isCap(value: unknown) {
  return value === undefined || value === null
    || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function isSettings(value: unknown): value is Settings {
  if (!object(value)) return false;
  const { projects, etag } = value as Record<string, unknown>;
  if (etag !== undefined && typeof etag !== "string") return false;
  if (projects === undefined) return true;
  if (!object(projects)) return false;
  const { allow_project_creation, default_max_projects } = projects as Record<string, unknown>;
  return (allow_project_creation === undefined || typeof allow_project_creation === "boolean")
    && isCap(default_max_projects);
}

function isQuotaDefaults(value: unknown): value is QuotaDefaults {
  if (!object(value)) return false;
  const { millivcpu, ram_mib, disk_gib, public_ip, etag } = value as Record<string, unknown>;
  return isCap(millivcpu) && isCap(ram_mib) && isCap(disk_gib) && isCap(public_ip)
    && (etag === undefined || typeof etag === "string");
}

function isAdminProject(value: unknown): value is AdminProject {
  if (!object(value) || !validId(value.id) || typeof value.name !== "string"
    || !/^[a-z][a-z0-9-]{0,62}$/.test(value.name) || !timestamp(value.created_at)) return false;
  const { caps, uses_defaults, created_by } = value as Record<string, unknown>;
  if (uses_defaults !== undefined && typeof uses_defaults !== "boolean") return false;
  if (created_by != null && !(object(created_by) && validId(created_by.id)
    && typeof created_by.name === "string")) return false;
  if (caps === undefined) return true;
  if (!object(caps)) return false;
  return isCap(caps.millivcpu) && isCap(caps.ram_mib) && isCap(caps.disk_gib) && isCap(caps.public_ip);
}

function isAdminProjectList(value: unknown): value is ListAllProjectsOutput {
  return object(value) && Array.isArray(value.items)
    && typeof value.total_size === "number" && Number.isSafeInteger(value.total_size)
    && value.total_size >= value.items.length
    && (value.next_page_token == null || typeof value.next_page_token === "string")
    && value.items.every(isAdminProject);
}

function hasAccountIdentity(value: unknown) {
  return object(value) && validId(value.id)
    && typeof value.username === "string" && typeof value.display_name === "string"
    && (value.kind === "local" || value.kind === "sso" || value.kind === "iam");
}

function isSession(value: unknown): value is LoginOutput {
  return object(value) && typeof value.is_admin === "boolean" && timestamp(value.expires_at)
    && (value.auth === "session" || value.auth === "token")
    && (value.csrf_token === undefined || typeof value.csrf_token === "string")
    && hasAccountIdentity(value.account);
}

function isMe(value: unknown): value is GetMeOutput {
  if (!object(value) || !object(value.account) || !hasAccountIdentity(value.account)
    || typeof value.account.is_admin !== "boolean" || !timestamp(value.account.created_at)
    || typeof value.can_create_projects !== "boolean" || !object(value.project_limit)) return false;
  const { max_projects, created_projects, over_limit } = value.project_limit;
  return (max_projects == null || (typeof max_projects === "number" && Number.isSafeInteger(max_projects) && max_projects >= 0))
    && typeof created_projects === "number" && Number.isSafeInteger(created_projects) && created_projects >= 0
    && typeof over_limit === "boolean";
}

function isAuthConfig(value: unknown): value is GetAuthConfigOutput {
  return object(value) && typeof value.cluster_name === "string" && typeof value.nephos_version === "string"
    && object(value.sso) && typeof value.sso.enabled === "boolean"
    && (value.sso.button_label == null || typeof value.sso.button_label === "string");
}

function isSsoConfig(value: unknown): value is GetSsoConfigOutput {
  return object(value)
    && (value.enabled === undefined || typeof value.enabled === "boolean")
    && (value.issuer === undefined || value.issuer === null || typeof value.issuer === "string")
    && (value.client_id === undefined || value.client_id === null || typeof value.client_id === "string")
    && (value.client_secret === undefined || typeof value.client_secret === "string")
    && (value.client_secret_set === undefined || typeof value.client_secret_set === "boolean")
    && (value.button_label === undefined || value.button_label === null || typeof value.button_label === "string")
    && (value.etag === undefined || typeof value.etag === "string");
}

export function startOidcUrl({ return_to }: StartOidcInput) {
  const { url } = operations.startOidc;
  return return_to === undefined ? url : `${url}?${new URLSearchParams({ return_to })}`;
}

function safeRequestId(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value) ? value : undefined;
}

function readViolations(problem: Record<string, unknown>) {
  if (!Array.isArray(problem.violations)) return [];
  return problem.violations.flatMap((value: unknown): FieldViolation[] => {
    if (!object(value) || typeof value.code !== "string" || typeof value.message !== "string"
      || !value.message.trim()) return [];
    return [typeof value.field === "string"
      ? { field: value.field, message: value.message }
      : { message: value.message }];
  });
}

export function createClient(send: typeof fetch = globalThis.fetch.bind(globalThis)) {
  async function checked(url: string, options: RequestInit) {
    const response = await send(url, {
      ...options, credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "error",
    });
    const headerId = safeRequestId(response.headers.get("X-Request-Id"));
    if (!response.ok) {
      const problem: unknown = await response.json().catch(() => undefined);
      const problemId = object(problem) ? safeRequestId(problem.request_id) : undefined;
      const isProblem = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase()
        === "application/problem+json";
      const violations = isProblem && object(problem) ? readViolations(problem) : [];
      throw new ApiError(response.status, headerId ?? problemId, violations);
    }
    return { response, headerId };
  }

  async function request(url: string, options: RequestInit) {
    const { response, headerId } = await checked(url, options);
    try {
      // Conditional reads and optimistic concurrency carry their tag on the header.
      return { body: await response.json(), requestId: headerId, etag: response.headers.get("ETag") ?? undefined };
    } catch (error) {
      if (error instanceof SyntaxError) throw new ApiError(0, headerId);
      throw error;
    }
  }

  return {
    async getAuthConfig(signal?: AbortSignal): Promise<GetAuthConfigOutput> {
      const { url, method } = operations.getAuthConfig;
      const { body, requestId } = await request(url, { method, signal });
      if (!isAuthConfig(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getSession(signal?: AbortSignal): Promise<GetSessionOutput> {
      const { url, method } = operations.getSession;
      const { body, requestId } = await request(url, { method, signal });
      if (!isSession(body)) throw new ApiError(0, requestId);
      return body;
    },
    // The Me concurrency tag lives only in the ETag header; updateMe sends it back as If-Match.
    async getMe(signal?: AbortSignal): Promise<GetMeOutput & { etag?: string }> {
      const { url, method } = operations.getMe;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isMe(body)) throw new ApiError(0, requestId);
      return etag === undefined ? body : { ...body, etag };
    },
    async updateMe(input: UpdateMeInput, signal?: AbortSignal): Promise<UpdateMeOutput & { etag?: string }> {
      const { url, method } = operations.updateMe;
      // The merge patch carries the changed fields; the etag rides along as If-Match for 412 handling.
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "etag"));
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const { body: saved, requestId, etag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isMe(saved)) throw new ApiError(0, requestId);
      return etag === undefined ? saved : { ...saved, etag };
    },
    async changeMyPassword(input: ChangeMyPasswordInput, signal?: AbortSignal): Promise<ChangeMyPasswordOutput> {
      const { url, method } = operations.changeMyPassword;
      // The 204 reply carries no body; only the settled status confirms the change.
      await checked(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
    },
    async login(input: LoginInput, signal?: AbortSignal): Promise<LoginOutput> {
      const { url, method } = operations.login;
      const { body, requestId } = await request(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      if (!isSession(body)) throw new ApiError(0, requestId);
      return body;
    },
    async logout(signal?: AbortSignal): Promise<LogoutOutput> {
      const { url, method } = operations.logout;
      // The 204 reply carries no body; only the settled status confirms the sign-out.
      await checked(url, { method, signal });
    },
    async getSsoConfig(signal?: AbortSignal): Promise<GetSsoConfigOutput> {
      const { url, method } = operations.getSsoConfig;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isSsoConfig(body)) throw new ApiError(0, requestId);
      return body.etag === undefined && etag !== undefined ? { ...body, etag } : body;
    },
    async setSsoConfig(input: SetSsoConfigInput, signal?: AbortSignal): Promise<GetSsoConfigOutput> {
      const { url, method } = operations.setSsoConfig;
      // Read-only fields never travel in the request body; the etag returns as If-Match.
      const body = Object.fromEntries(Object.entries(input)
        .filter(([key]) => key !== "etag" && key !== "client_secret_set"));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const { body: saved, requestId, etag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isSsoConfig(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && etag !== undefined ? { ...saved, etag } : saved;
    },
    async listProjects(input: ListProjectsInput = {}, signal?: AbortSignal): Promise<ListProjectsOutput> {
      const { url, method } = operations.listProjects;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isPage(body)) throw new ApiError(0, requestId);
      return body;
    },
    async listUsers(input: ListUsersInput = {}, signal?: AbortSignal): Promise<ListUsersOutput> {
      const { url, method } = operations.listUsers;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isUserList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async createUser(input: CreateUserInput, signal?: AbortSignal): Promise<CreateUserOutput> {
      const { url, method } = operations.createUser;
      const { idempotency_key, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      // Retried creates reuse one key so a duplicate POST cannot mint two accounts.
      if (idempotency_key !== undefined) headers["Idempotency-Key"] = idempotency_key;
      const { body: saved, requestId } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isAdminUser(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    async updateUser(input: UpdateUserInput, signal?: AbortSignal): Promise<UpdateUserOutput> {
      const { url, method } = operations.updateUser;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      const body = Object.fromEntries(Object.entries(input)
        .filter(([key]) => key !== "user" && key !== "etag"));
      const { body: saved, requestId } = await request(url.replace("{user}", encodeURIComponent(input.user)), {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isAdminUser(saved)) throw new ApiError(0, requestId);
      return saved;
    },
    async deleteUser(input: DeleteUserInput, signal?: AbortSignal): Promise<DeleteUserOutput> {
      const { url, method } = operations.deleteUser;
      const headers: Record<string, string> = {};
      if (input.etag !== undefined) headers["If-Match"] = input.etag;
      await checked(url.replace("{user}", encodeURIComponent(input.user)), { method, signal, headers });
    },
    async resetUserPassword(input: ResetUserPasswordInput, signal?: AbortSignal): Promise<ResetUserPasswordOutput> {
      const { url, method } = operations.resetUserPassword;
      // The 204 reply carries no body; only the settled status confirms the reset.
      const body = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "user"));
      await checked(url.replace("{user}", encodeURIComponent(input.user)), {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
    },
    async getSettings(signal?: AbortSignal): Promise<GetSettingsOutput> {
      const { url, method } = operations.getSettings;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isSettings(body)) throw new ApiError(0, requestId);
      return body.etag === undefined && etag !== undefined ? { ...body, etag } : body;
    },
    async updateSettings(input: UpdateSettingsInput, signal?: AbortSignal): Promise<UpdateSettingsOutput> {
      const { url, method } = operations.updateSettings;
      // The readOnly etag never travels in the merge patch; it returns as If-Match.
      const { etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isSettings(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && savedEtag !== undefined ? { ...saved, etag: savedEtag } : saved;
    },
    async listAllProjects(input: ListAllProjectsInput = {}, signal?: AbortSignal): Promise<ListAllProjectsOutput> {
      const { url, method } = operations.listAllProjects;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const { body, requestId } = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isAdminProjectList(body)) throw new ApiError(0, requestId);
      return body;
    },
    async getQuotaDefaults(signal?: AbortSignal): Promise<GetQuotaDefaultsOutput> {
      const { url, method } = operations.getQuotaDefaults;
      const { body, requestId, etag } = await request(url, { method, signal });
      if (!isQuotaDefaults(body)) throw new ApiError(0, requestId);
      return body.etag === undefined && etag !== undefined ? { ...body, etag } : body;
    },
    async setQuotaDefaults(input: SetQuotaDefaultsInput, signal?: AbortSignal): Promise<SetQuotaDefaultsOutput> {
      const { url, method } = operations.setQuotaDefaults;
      const { etag, ...body } = input;
      const headers: Record<string, string> = { "Content-Type": "application/merge-patch+json" };
      if (etag !== undefined) headers["If-Match"] = etag;
      const { body: saved, requestId, etag: savedEtag } = await request(url, {
        method, signal, headers, body: JSON.stringify(body),
      });
      if (!isQuotaDefaults(saved)) throw new ApiError(0, requestId);
      return saved.etag === undefined && savedEtag !== undefined ? { ...saved, etag: savedEtag } : saved;
    },
  };
}
