import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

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

export async function apiFetch(path: string, init: RequestInit = {}) {
  const { data, error } = await getSupabaseBrowserClient().auth.getSession();
  if (error) throw new Error("Unable to retrieve your sign-in session.");
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Your session has expired. Please sign in again.");

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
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
      if (!response.ok) return null;
      return await response.blob();
    })
    .catch(() => null);

  fileBlobCache.set(path, request);
  return request;
}
