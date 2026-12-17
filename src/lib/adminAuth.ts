import { SignJWT, jwtVerify, type JWTPayload } from "jose";

const SESSION_COOKIE_NAME = "admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
// The installed TORA Admin app on the founder's phone (full scope only).
const REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 30;

function getSecret(): Uint8Array {
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret) throw new Error("ADMIN_JWT_SECRET is not set");
  return new TextEncoder().encode(secret);
}

// Two scopes: 'full' (Alessandro — everything under /admin) and 'beta'
// (Jenn — /beta-admin and the /api/admin/beta APIs only). The proxy enforces the split.
export type AdminScope = "full" | "beta";

// Ties each session to the password that opened it, so rotating
// ADMIN_PASSWORD (or BETA_ADMIN_PASSWORD) signs out every session it issued,
// the 30-day phone session included. Keyed with the JWT secret, so the tag
// in a leaked token says nothing about the password.
// Every admin API call verifies a token, so the tag is cached per input.
const tagCache = new Map<string, Promise<string>>();
function passwordTag(scope: AdminScope): Promise<string> {
  const password = scope === "beta" ? process.env.BETA_ADMIN_PASSWORD : process.env.ADMIN_PASSWORD;
  const input = `${process.env.ADMIN_JWT_SECRET}\u0000${scope}\u0000${password || ""}`;
  let tag = tagCache.get(input);
  if (!tag) {
    tag = crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)).then((d) =>
      Array.from(new Uint8Array(d).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("")
    );
    tagCache.set(input, tag);
  }
  return tag;
}

/** Seconds a new session lasts: 30 days only for the full scope in the installed app. */
export const sessionTtl = (scope: AdminScope, remember: boolean) =>
  scope === "full" && remember ? REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS;

export async function createAdminSessionToken(scope: AdminScope = "full", ttlSeconds = SESSION_TTL_SECONDS): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin", scope, pv: await passwordTag(scope) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("admin")
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(getSecret());
}

export async function verifyAdminSessionToken(
  token: string
): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
    });
    if (payload.role !== "admin") return null;
    const scope: AdminScope = payload.scope === "beta" ? "beta" : "full";
    if (payload.pv !== (await passwordTag(scope))) return null;
    return payload;
  } catch {
    return null;
  }
}

export const adminSession = {
  cookieName: SESSION_COOKIE_NAME,
  ttlSeconds: SESSION_TTL_SECONDS,
};
