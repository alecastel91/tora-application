import { NextRequest } from 'next/server';
import { proxyAdmin } from '../_lib';

const RANGES = ['7', '30', '90', '365'];

/** Strategic overview on prod (members, funnel, marketplace, cities, money, campaigns). */
export async function GET(req: NextRequest) {
  const days = req.nextUrl.searchParams.get('days') ?? '30';
  return proxyAdmin('prod', `/insights?days=${RANGES.includes(days) ? days : '30'}`);
}
