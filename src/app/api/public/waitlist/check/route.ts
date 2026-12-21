import { NextResponse } from 'next/server';
import { checkLimit, clientIp, recordEvent } from '@/lib/security';

// The answer says whether an address has applied or been invited, so it is
// rationed per visitor. The backend only sees Vercel's IP; this proxy sees the
// visitor's. An honest applicant checks one or two addresses; a 429 makes the
// form skip the check and go on (the form treats any failure that way).
const CHECK_IP_LIMIT = 10;
const CHECK_WINDOW_SECONDS = 3600;

/**
 * Public duplicate-check for the apply form. No auth — the form on
 * torahub.io is anonymous. Returns only { exists, allowReapply }, no
 * PII, so this path doesn't re-introduce the leak we just closed.
 *
 * Query: ?email=...&env=production|test
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email') || '';
    const env = searchParams.get('env') || 'production';

    if (!email.includes('@')) {
      return NextResponse.json({ error: 'valid email is required' }, { status: 400 });
    }

    const ip = clientIp(request);
    const limit = await checkLimit('waitlist_check_ip', ip, CHECK_IP_LIMIT, CHECK_WINDOW_SECONDS);
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const backendUrl = process.env.BACKEND_API_URL;
    if (!backendUrl) {
      return NextResponse.json(
        { error: 'Server misconfigured: BACKEND_API_URL missing' },
        { status: 500 }
      );
    }

    // The count write (never throws) runs beside the backend call, not before it.
    const [res] = await Promise.all([
      fetch(
        `${backendUrl}/public/waitlist/check?email=${encodeURIComponent(email)}&env=${encodeURIComponent(env)}`,
        // The key tells the backend this call is the website (one Vercel IP for
        // every visitor), already limited here per visitor.
        { cache: 'no-store', headers: process.env.INVITATION_API_KEY ? { 'x-api-key': process.env.INVITATION_API_KEY } : undefined }
      ),
      recordEvent('waitlist_check_ip', ip),
    ]);
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error('[public/waitlist/check] Error:', err);
    return NextResponse.json({ error: 'Check failed' }, { status: 500 });
  }
}
