import { NextRequest } from 'next/server';
import { proxyAdmin } from '../_lib';

/** Public pages on prod: LIVE, or PENDING (switched on, not live yet, with the reason). */
export const GET = (req: NextRequest) => {
  const status = req.nextUrl.searchParams.get('status') === 'PENDING' ? 'PENDING' : 'LIVE';
  return proxyAdmin('prod', `/public-pages?status=${status}`);
};
