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

export async function createAdminSessionToken(scope: AdminScope = "full", ttlSeconds = SESSION_TTL_SECONDS): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin", scope })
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
    return payload;
  } catch {
    return null;
  }
}

export const adminSession = {
  cookieName: SESSION_COOKIE_NAME,
  ttlSeconds: SESSION_TTL_SECONDS,
  rememberTtlSeconds: REMEMBER_TTL_SECONDS,
};
