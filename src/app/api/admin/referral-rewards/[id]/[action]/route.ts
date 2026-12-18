import { NextRequest, NextResponse } from 'next/server';
import { isUuid, proxyAdmin } from '../../../_lib';

/** void: cancel a reward not applied yet. approve: release one held for review (same card) back into the 14-day hold. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await params;
  if (!isUuid(id) || (action !== 'void' && action !== 'approve')) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  return proxyAdmin('prod', `/referral-rewards/${id}/${action}`, { method: 'POST' });
}
