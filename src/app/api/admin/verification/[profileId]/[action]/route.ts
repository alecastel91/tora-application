import { NextResponse } from 'next/server';
import { proxyAdmin, isUuid } from '../../../_lib';

const ALLOWED_ACTIONS = new Set(['verify', 'reject']);

/** POST { code?, instagram? } → verify or reject one pending profile, as the admin saw it. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ profileId: string; action: string }> }
) {
  const { profileId, action } = await params;
  // Both join the upstream URL.
  if (!isUuid(profileId)) return NextResponse.json({ error: 'Invalid profile id' }, { status: 400 });
  if (!ALLOWED_ACTIONS.has(action)) return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  const { code, instagram } = (await request.json().catch(() => null)) ?? {};
  return proxyAdmin('prod', `/verification/${profileId}/${action}`, { method: 'POST', body: { reviewedBy: 'dashboard', seen: { code, instagram } } });
}
