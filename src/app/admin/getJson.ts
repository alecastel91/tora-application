/** GET (or `init`) an admin API route as JSON; anything but a JSON success throws what went wrong. */
export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  // A gateway or crash page is HTML, not JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `HTTP ${res.status}`);
  return data as T;
}
