export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(65_000),
    ...init,
  });
  if (response.status === 401 && !url.startsWith("/api/auth/") && typeof window !== "undefined") window.location.replace("/login");
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(data?.error?.message || "This request could not finish. Please try again.", response.status);
  return data as T;
}

export const jsonBody = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const errorMessage = (error: unknown) => error instanceof Error ? (error.name === "TimeoutError" ? "This is taking too long. Your saved recommendations are safe. Please try again." : error.message) : "Something went wrong. Please try again.";
