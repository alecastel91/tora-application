import { NextRequest } from 'next/server';
import { proxyAdmin } from '../_lib';

/** Strategic overview on prod (members, funnel, marketplace, cities, money, campaigns). The backend refuses a range it does not offer. */
export async function GET(req: NextRequest) {
  const days = req.nextUrl.searchParams.get('days') ?? '30';
  return proxyAdmin('prod', `/insights?${new URLSearchParams({ days })}`);
}
