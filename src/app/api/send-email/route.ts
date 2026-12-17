import { NextResponse, after } from 'next/server';
import { Resend } from 'resend';
import { buildApplicationReceived } from '@/lib/memberEmails';
import { checkLimit, clientIp, recordEvent, serviceClient } from '@/lib/security';
import { notifyAdmin } from '@/lib/adminNotify';

const resend = new Resend(process.env.RESEND_API_KEY);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The applicant has just been written to the waitlist, so the row is seconds old.
const WINDOW_SECONDS = 10 * 60;
const PER_EMAIL_LIMIT = 1;   // one confirmation per address per window
const PER_IP_LIMIT = 10;     // a shared office IP can still put several people through

/**
 * Application received: the first email anyone gets from TORA, so it uses the hero shell.
 *
 * The apply form calls this right after inserting the application, with no
 * session to present — it is a public form. The proof that the caller is a
 * real applicant is therefore the application itself: we only send if a
 * waitlist row for exactly this address was created in the last ten minutes.
 * Without that check the route is an open relay for branded mail from
 * mail.torahub.io, which costs us the domain's reputation and the Resend quota.
 */
export async function POST(request: Request) {
  try {
    const { firstName: rawName, email, role, language } = await request.json();
    if (typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
    }
    const firstName = String(rawName || '').trim().slice(0, 60);
    // Both reach the template; neither is free-form in a legitimate call.
    const safeRole = String(role || '').trim().slice(0, 40);
    const safeLang = String(language || '').trim().slice(0, 10);

    const sb = serviceClient();
    if (!sb) {
      // Fail closed: unverified, so not sent. Louder than a silent open relay.
      console.error('[send-email] SUPABASE_SERVICE_ROLE_KEY is not set — cannot verify the applicant');
      return NextResponse.json({ error: 'Not configured' }, { status: 503 });
    }

    const ip = clientIp(request);
    const [byEmail, byIp] = await Promise.all([
      checkLimit('apply_email', email, PER_EMAIL_LIMIT, WINDOW_SECONDS),
      checkLimit('apply_ip', ip, PER_IP_LIMIT, WINDOW_SECONDS),
    ]);
    if (!byEmail.allowed || !byIp.allowed) {
      console.warn(`[send-email] rate limited (email ${byEmail.count}, ip ${byIp.count})`);
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    if (!(await hasFreshApplication(sb, email))) {
      console.warn('[send-email] no recent application for the requested address — not sending');
      return NextResponse.json({ error: 'No recent application' }, { status: 403 });
    }

    // A real application just landed: tell the TORA Admin app once the applicant has their answer.
    after(() => notifyAdmin({ type: 'APPLICATION', role: safeRole, name: firstName }));

    const built = buildApplicationReceived({ firstName, email, role: safeRole, lang: safeLang || undefined });

    const { data, error } = await resend.emails.send({
      from: 'TORA <noreply@mail.torahub.io>',
      replyTo: 'support@torahub.io',
      to: [email],
      subject: built.subject,
      html: built.html,
      text: built.text,
    });

    if (error) {
      console.error('Resend error:', error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await Promise.all([
      recordEvent('apply_email', email),
      recordEvent('apply_ip', ip),
    ]);

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Email API error:', error);
    return NextResponse.json(
      { error: 'Failed to send email' },
      { status: 500 }
    );
  }
}

/**
 * Was an application for this exact address written in the last ten minutes?
 *
 * The window is read first and the addresses compared in JS, rather than
 * filtering on the email in SQL: `ilike` treats `_` as a single-character
 * wildcard and `_` is legal in an email local part, so a pattern match could
 * be satisfied by somebody else's row. Ten minutes of applications is a
 * handful of rows, so reading them is cheap and the comparison is exact.
 */
async function hasFreshApplication(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  email: string
): Promise<boolean> {
  const table = (process.env.NEXT_PUBLIC_ENV_MODE || 'production') === 'test' ? 'waitlist_test' : 'waitlist';
  const since = new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString();

  const { data, error } = await sb
    .from(table)
    .select('email')
    .gte('created_at', since)
    .limit(200);

  if (error) {
    console.error('[send-email] waitlist lookup failed:', error.message);
    return false;
  }
  const wanted = email.toLowerCase();
  return (data || []).some((row) => String(row.email || '').toLowerCase() === wanted);
}
