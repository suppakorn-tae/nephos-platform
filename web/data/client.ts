// Owns same-origin JSON requests, cancellation and response checks for the static dashboard.
import { operations } from "./contract.ts";
import type { GetSessionOutput, LoginInput, LoginOutput, ListProjectsInput, ListProjectsOutput } from "./contract.ts";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(status ? `Request failed (HTTP ${status})` : "Invalid response");
    this.status = status;
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validId(value: unknown) {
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

function isSession(value: unknown): value is LoginOutput {
  return object(value) && typeof value.is_admin === "boolean" && timestamp(value.expires_at)
    && (value.auth === "session" || value.auth === "token")
    && (value.csrf_token === undefined || typeof value.csrf_token === "string")
    && object(value.account) && validId(value.account.id)
    && typeof value.account.username === "string" && typeof value.account.display_name === "string"
    && (value.account.kind === "local" || value.account.kind === "sso" || value.account.kind === "iam");
}

export function createClient(send: typeof fetch = globalThis.fetch.bind(globalThis)) {
  async function request(url: string, options: RequestInit): Promise<unknown> {
    const response = await send(url, {
      ...options, credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "error",
    });
    if (!response.ok) throw new ApiError(response.status);
    try {
      return await response.json();
    } catch (error) {
      if (error instanceof SyntaxError) throw new ApiError(0);
      throw error;
    }
  }

  return {
    async getSession(signal?: AbortSignal): Promise<GetSessionOutput> {
      const { url, method } = operations.getSession;
      const result = await request(url, { method, signal });
      if (!isSession(result)) throw new ApiError(0);
      return result;
    },
    async login(input: LoginInput, signal?: AbortSignal): Promise<LoginOutput> {
      const { url, method } = operations.login;
      const result = await request(url, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      if (!isSession(result)) throw new ApiError(0);
      return result;
    },
    async listProjects(input: ListProjectsInput = {}, signal?: AbortSignal): Promise<ListProjectsOutput> {
      const { url, method } = operations.listProjects;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const result = await request(params.size ? url + "?" + params : url, { method, signal });
      if (!isPage(result)) throw new ApiError(0);
      return result;
    },
  };
}
