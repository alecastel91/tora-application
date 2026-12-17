import { NextResponse } from "next/server";
import { createAdminSessionToken, adminSession } from "@/lib/adminAuth";
import { checkLimit, clientIp, recordEvent } from "@/lib/security";

// Five wrong guesses from one address, then that address waits out the window.
const FAIL_LIMIT = 5;
const WINDOW_SECONDS = 15 * 60;

export async function POST(request: Request) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    return NextResponse.json(
      { error: "Server misconfigured" },
      { status: 500 }
    );
  }

  let body: { password?: string; remember?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const submitted = body?.password;
  if (typeof submitted !== "string" || submitted.length === 0) {
    return NextResponse.json({ error: "Password required" }, { status: 400 });
  }

  // A wrong guess used to cost 400ms and nothing else, so guesses could be run
  // in parallel for as long as the attacker liked. Count them per IP instead.
  // If the store is unreachable the attempt is allowed through: the password
  // still has to be right, and failing closed would lock the founder out of
  // the dashboard whenever Supabase hiccups.
  const ip = clientIp(request);
  const limit = await checkLimit("admin_login_fail", ip, FAIL_LIMIT, WINDOW_SECONDS);
  if (!limit.allowed) {
    console.warn(`[admin/login] locked out: ${limit.count} failures in the window`);
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429 }
    );
  }

  // Two credentials, one endpoint: ADMIN_PASSWORD grants the full scope,
  // BETA_ADMIN_PASSWORD (Jenn) grants the beta-cockpit-only scope.
  const betaExpected = process.env.BETA_ADMIN_PASSWORD;
  let scope: "full" | "beta" | null = null;
  if (constantTimeEquals(submitted, expected)) scope = "full";
  else if (betaExpected && constantTimeEquals(submitted, betaExpected)) scope = "beta";

  if (!scope) {
    console.warn(`[admin/login] failed attempt (${limit.count + 1} in the window)`);
    await recordEvent("admin_login_fail", ip);
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }

  const ttl = scope === "full" && body.remember === true ? adminSession.rememberTtlSeconds : adminSession.ttlSeconds;
  const token = await createAdminSessionToken(scope, ttl);
  const response = NextResponse.json({ ok: true, scope });
  response.cookies.set(adminSession.cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ttl,
  });
  return response;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
