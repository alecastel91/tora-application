import { NextRequest, NextResponse } from 'next/server';

/**
 * Shared server-side proxy for the admin dashboard and the beta cockpit.
 * Session gating comes from src/proxy.ts (/api/admin/:path*); the API key
 * never leaves the server. 'beta' targets the beta backend under
 * /admin/beta (falling back to the prod pair for local dev where both
 * stacks are the same).
 */
export type AdminTarget = 'prod' | 'beta';

const targets: Record<AdminTarget, () => { backendUrl?: string; apiKey?: string; base: string }> = {
  prod: () => ({ backendUrl: process.env.BACKEND_API_URL, apiKey: process.env.INVITATION_API_KEY, base: '/admin' }),
  beta: () => ({
    backendUrl: process.env.BETA_BACKEND_API_URL || process.env.BACKEND_API_URL,
    apiKey: process.env.BETA_INVITATION_API_KEY || process.env.INVITATION_API_KEY,
    base: '/admin/beta',
  }),
};

/**
 * `core: true` reaches the routes every backend mounts under /admin rather
 * than beta's own twin under /admin/beta — the beta server guards both with
 * the same key, so a queue needs no second copy of its routes to be worked
 * from the cockpit.
 */
export async function proxyAdmin(target: AdminTarget, path: string, init?: { method?: string; body?: unknown; core?: boolean; root?: boolean }) {
  const { backendUrl, apiKey, base: ownBase } = targets[target]();
  // root: a backend route outside /admin (e.g. the public VAPID key).
  const base = init?.root ? '' : init?.core ? '/admin' : ownBase;
  if (!backendUrl || !apiKey) {
    return NextResponse.json({ error: `Server misconfigured: ${target} backend env missing` }, { status: 500 });
  }
  try {
    const res = await fetch(`${backendUrl}${base}${path}`, {
      method: init?.method || 'GET',
      headers: { 'x-api-key': apiKey, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
      cache: 'no-store',
    });
    // A route the backend doesn't have answers with Express's HTML 404, not JSON.
    const data = await res.json().catch(() => ({ error: `Backend answered ${res.status}` }));
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    console.error(`[admin proxy ${target}]`, path, err);
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** POST { postId, action } → /reports/:postId on the chosen backend. */
/** Close one report in the moderation queue (profiles, messages, posts). */
export async function moderationAction(target: AdminTarget, req: NextRequest) {
  const { reportId, action, resolution, postAction } = await req.json();
  if (!isUuid(reportId)) return NextResponse.json({ error: 'Invalid report id' }, { status: 400 });
  return proxyAdmin(target, `/moderation/${reportId}`, { method: 'POST', body: { action, resolution, postAction } });
}

export async function postReportAction(target: AdminTarget, req: NextRequest) {
  const { postId, action } = await req.json();
  // The id joins the upstream URL, so it must be a plain uuid (no traversal).
  if (!isUuid(postId)) return NextResponse.json({ error: 'Invalid post id' }, { status: 400 });
  return proxyAdmin(target, `/reports/${postId}`, { method: 'POST', body: { action } });
}

/**
 * Artist profiles agents built before the artist joined: TORA approves each
 * before the agent can invite. ?status=PENDING lists the approved ones still
 * waiting for the artist to accept; anything else is the review queue.
 */
export const draftQueue = (target: AdminTarget, req?: NextRequest) => {
  const asked = req?.nextUrl.searchParams.get('status');
  const status = asked === 'PENDING' || asked === 'CLAIMED' ? asked : 'IN_REVIEW';
  return proxyAdmin(target, `/artist-drafts?status=${status}`, { core: true });
};

/**
 * POST { profileId, action, profileUpdatedAt?, email? } → /artist-drafts/:profileId/(approve|reject)
 * on the chosen backend. An approval carries the version the admin looked at,
 * so the backend can refuse it (409 DRAFT_CHANGED) when the agent edited the
 * draft, or its invitation address, after the queue was loaded.
 */
export async function draftAction(target: AdminTarget, req: NextRequest) {
  const { profileId, action, profileUpdatedAt, email } = await req.json().catch(() => ({}));
  if (!isUuid(profileId)) return NextResponse.json({ error: 'Invalid profile id' }, { status: 400 });
  if (action !== 'approve' && action !== 'reject') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  const seen = action !== 'approve' ? undefined : {
    ...(typeof profileUpdatedAt === 'string' && !Number.isNaN(Date.parse(profileUpdatedAt)) ? { profileUpdatedAt } : {}),
    ...(typeof email === 'string' && email.length <= 320 ? { email } : {}),
  };
  return proxyAdmin(target, `/artist-drafts/${profileId}/${action}`, { method: 'POST', core: true, body: seen && Object.keys(seen).length ? seen : undefined });
}
