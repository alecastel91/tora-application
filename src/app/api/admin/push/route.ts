import { NextRequest, NextResponse } from 'next/server';
import { proxyAdmin } from '../_lib';

/**
 * TORA Admin notifications on the founder's phone (prod only).
 * GET → the backend's VAPID public key; POST/DELETE { subscription | endpoint }
 * save or remove this device as a receiver of admin pushes.
 */
export const GET = () => proxyAdmin('prod', '/push/vapid-public-key', { root: true });

const isPushUrl = (v: unknown): v is string => typeof v === 'string' && v.startsWith('https://') && v.length <= 2048;

export async function POST(req: NextRequest) {
  const { subscription } = await req.json().catch(() => ({}));
  const { endpoint, keys } = subscription || {};
  if (!isPushUrl(endpoint) || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 });
  }
  return proxyAdmin('prod', '/push-subscriptions', { method: 'POST', body: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } });
}

export async function DELETE(req: NextRequest) {
  const { endpoint } = await req.json().catch(() => ({}));
  if (!isPushUrl(endpoint)) return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 });
  return proxyAdmin('prod', '/push-subscriptions', { method: 'DELETE', body: { endpoint } });
}
