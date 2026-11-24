import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Server-only security helpers: the service-role Supabase client, a rate
 * limiter, and constant-time secret comparison.
 *
 * WHY A TABLE AND NOT MEMORY
 *   Every route here runs on Vercel, where each request may land on a fresh
 *   serverless instance. A counter in a module-level Map is per-instance, so
 *   an attacker spraying requests gets a new allowance each time. The counter
 *   has to live in shared storage, and the only shared storage this project
 *   already has is Postgres.
 *
 *   `security_events` is append-only: one row per attempt, and the limit is a
 *   COUNT over a time window. Inserts don't race with each other the way a
 *   read-modify-write counter does, and the same rows are the failed-attempt
 *   log the audit asked for.
 *
 * WHAT IS STORED
 *   Never the email or the IP itself — only a salted SHA-256 of it. The table
 *   can answer "how many attempts from this caller" without becoming a new
 *   place that holds personal data.
 */

const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";

let cached: SupabaseClient | null = null;

/** The service-role client, or null when the key isn't configured. */
export function serviceClient(): SupabaseClient | null {
  if (!SERVICE_KEY || !SUPABASE_URL) return null;
  if (!cached) {
    cached = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

/** The caller's IP. Vercel sets x-forwarded-for; the left-most entry is the client. */
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Salted hash — what goes in the table, so no raw email or IP is stored. */
export function fingerprint(value: string): string {
  const salt = process.env.ADMIN_JWT_SECRET || "tora-fallback-salt";
  return createHash("sha256").update(`${salt}:${value.toLowerCase()}`).digest("hex");
}

export type LimitVerdict = { allowed: boolean; count: number; store: "db" | "unavailable" };

/**
 * How many events of `kind` this key produced inside the window, and whether
 * that is still under `limit`. `store: "unavailable"` means the question could
 * not be answered — each caller decides whether that opens or closes the door.
 */
export async function checkLimit(
  kind: string,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<LimitVerdict> {
  const sb = serviceClient();
  if (!sb) return { allowed: true, count: 0, store: "unavailable" };

  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count, error } = await sb
    .from("security_events")
    .select("id", { count: "exact", head: true })
    .eq("kind", kind)
    .eq("key", fingerprint(key))
    .gte("created_at", since);

  if (error) {
    console.error(`[security] count failed for ${kind}:`, error.message);
    return { allowed: true, count: 0, store: "unavailable" };
  }
  const seen = count ?? 0;
  return { allowed: seen < limit, count: seen, store: "db" };
}

/** Record one attempt. Never throws: a failed write must not break the request. */
export async function recordEvent(kind: string, key: string, detail?: string): Promise<void> {
  const sb = serviceClient();
  if (!sb) return;
  const { error } = await sb
    .from("security_events")
    .insert([{ kind, key: fingerprint(key), detail: detail?.slice(0, 200) || null }]);
  if (error) console.error(`[security] insert failed for ${kind}:`, error.message);
}

/** Constant-time string compare that doesn't leak length through an early return. */
export function secretsMatch(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
