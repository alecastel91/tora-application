import { NextRequest } from 'next/server';
import { proxyAdmin } from '../_lib';

const STATUSES = ['HELD', 'REVIEW', 'CONFIRMED', 'VOID'];

/** Referral rewards on prod, newest first; ?status= narrows to one state. */
export async function GET(req: NextRequest) {
  const status = req.nextUrl.searchParams.get('status');
  return proxyAdmin('prod', `/referral-rewards${status && STATUSES.includes(status) ? `?status=${status}` : ''}`);
}
