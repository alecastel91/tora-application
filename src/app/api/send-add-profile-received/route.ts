import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { buildAddProfileReceived } from '@/lib/memberEmails';
import { secretsMatch } from '@/lib/security';

const resend = new Resend(process.env.RESEND_API_KEY);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Only the backend calls this (tora-backend routes/invitations.js), so it asks
 * for the shared server key. Without the check, anyone could make TORA send
 * branded mail from mail.torahub.io to any address, with `profileName` as the
 * attacker's own text — a phishing channel on our verified domain.
 *
 * DEPLOY ORDER: the backend already sends `x-api-key`. If that ever changes,
 * this route starts 401-ing and add-profile emails stop.
 */
export async function POST(request: Request) {
  const expected = process.env.INVITATION_API_KEY;
  if (!expected) {
    console.error('[send-add-profile-received] INVITATION_API_KEY is not set');
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  }
  const presented = request.headers.get('x-api-key');
  if (!presented || !secretsMatch(presented, expected)) {
    console.warn('[send-add-profile-received] rejected a call without a valid key');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { email, role, profileName: rawProfileName, language } = await request.json();

    if (typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
    }
    // Free text that lands in the email body — bounded so it can't carry a message.
    const profileName = String(rawProfileName || '').trim().slice(0, 80);

    const built = buildAddProfileReceived({ role, profileName, lang: language });

    const { data, error } = await resend.emails.send({
      from: 'TORA <noreply@mail.torahub.io>',
      to: [email],
      subject: built.subject,
      html: built.html,
      text: built.text,
    });

    if (error) {
      console.error('Resend error:', error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Add-profile-received email error:', error);
    return NextResponse.json(
      { error: 'Failed to send email' },
      { status: 500 }
    );
  }
}
