import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  status: number;
  code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const capMs = Math.min(2000, 200 * 2 ** attempt);
  const jitterMs = Math.floor(Math.random() * capMs);
  await new Promise((resolve) => setTimeout(resolve, jitterMs));
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (init.signal) {
    if (init.signal.aborted) controller.abort();
    else init.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const { data, error } = await getSupabaseBrowserClient().auth.getSession();
  if (error) throw new Error("Unable to retrieve your sign-in session.");
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Your session has expired. Please sign in again.");

  const method = String(init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (!headers.has("X-Request-ID")) {
    headers.set("X-Request-ID", createRequestId());
  }
  if (["POST", "PUT", "PATCH"].includes(method) && !headers.has("Idempotency-Key")) {
    headers.set("Idempotency-Key", createRequestId());
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const isIdempotentGet = method === "GET" || method === "HEAD";
  const maxRetries = isIdempotentGet ? 2 : 0;

  let attempt = 0;
  while (true) {
    try {
      const response = await fetchWithTimeout(
        `${apiBaseUrl}${path}`,
        { ...init, headers, cache: "no-store" },
        DEFAULT_REQUEST_TIMEOUT_MS
      );
      if (isIdempotentGet && [502, 503, 504].includes(response.status) && attempt < maxRetries) {
        await sleepWithJitter(attempt);
        attempt += 1;
        continue;
      }
      return response;
    } catch (err) {
      if (isIdempotentGet && attempt < maxRetries && !(init.signal?.aborted)) {
        await sleepWithJitter(attempt);
        attempt += 1;
        continue;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new ApiError("The request timed out. Please check your connection and try again.", 408, "request_timeout");
      }
      throw err;
    }
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  if (response.status === 204) return undefined as T;

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = isRecord(result) ? result : {};
    const nestedError = isRecord(body.error) ? body.error : null;
    const message =
      typeof nestedError?.message === "string"
        ? nestedError.message
        : typeof body.error === "string"
          ? body.error
          : "The request could not be completed.";
    throw new ApiError(
      message,
      response.status,
      typeof nestedError?.code === "string"
        ? nestedError.code
        : typeof body.code === "string"
          ? body.code
          : null
    );
  }
  return result as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const fileBlobCache = new Map<string, Promise<Blob | null>>();

export function fetchAuthenticatedFileBlob(path: string): Promise<Blob | null> {
  const existing = fileBlobCache.get(path);
  if (existing) return existing;

  const request = apiFetch(path)
    .then(async (response) => {
      if (!response.ok) {
        fileBlobCache.delete(path);
        return null;
      }
      return await response.blob();
    })
    .catch(() => {
      fileBlobCache.delete(path);
      return null;
    });

  fileBlobCache.set(path, request);
  return request;
}
