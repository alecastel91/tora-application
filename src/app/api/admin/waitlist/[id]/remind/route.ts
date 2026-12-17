import { NextResponse } from 'next/server';
import { isUuid, proxyAdmin } from '../../../_lib';

/**
 * Send the next invitation reminder now (R1 → R3). Prod waitlist only: the
 * backend refuses env=test. 409 SIGNED_UP / REMINDERS_DONE / NOT_REMINDABLE,
 * 429 DAILY_CAP, 502 when the email failed.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  return proxyAdmin('prod', `/waitlist/${id}/remind`, { method: 'POST' });
}
