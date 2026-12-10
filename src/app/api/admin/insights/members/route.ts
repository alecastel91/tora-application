import { NextRequest } from 'next/server';
import { proxyAdmin } from '../../_lib';

// Only these parameters reach the backend, which refuses bad values with a 400.
const KEYS = ['stage', 'role', 'plan', 'sort', 'limit', 'q', 'cursor'];

/** One page of members with their furthest funnel step and activity counts. */
export async function GET(req: NextRequest) {
  const out = new URLSearchParams();
  for (const k of KEYS) {
    const v = req.nextUrl.searchParams.get(k)?.trim();
    if (v) out.set(k, v);
  }
  return proxyAdmin('prod', `/insights/members?${out}`);
}
