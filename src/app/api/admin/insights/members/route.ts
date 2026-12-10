import { NextRequest, NextResponse } from 'next/server';
import { proxyAdmin } from '../../_lib';
import { INSIGHT_PLANS, INSIGHT_ROLES, STEP_LABEL } from '@/lib/insights';

const has = (list: readonly string[]) => (v: string) => list.includes(v);

// Only known parameters reach the upstream query string; a known one with a
// bad value is refused rather than dropped, so a filter never silently vanishes.
const ALLOWED: Record<string, (v: string) => boolean> = {
  stage: has(Object.keys(STEP_LABEL)),
  role: has(INSIGHT_ROLES),
  plan: has(INSIGHT_PLANS),
  sort: (v) => v === 'lastLogin' || v === 'createdAt',
  limit: (v) => /^\d{1,3}$/.test(v) && +v >= 1 && +v <= 100,
  q: (v) => v.length <= 100,
  cursor: (v) => v.length <= 200,
};

/** One page of members with their furthest funnel step and activity counts. */
export async function GET(req: NextRequest) {
  const out = new URLSearchParams();
  for (const [k, ok] of Object.entries(ALLOWED)) {
    const v = req.nextUrl.searchParams.get(k)?.trim();
    if (!v) continue;
    if (!ok(v)) return NextResponse.json({ error: `Invalid ${k}` }, { status: 400 });
    out.set(k, v);
  }
  return proxyAdmin('prod', `/insights/members?${out}`);
}
