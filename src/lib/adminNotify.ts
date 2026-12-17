/**
 * Asks the backend to push an admin event to the TORA Admin app on the
 * founder's phone. The backend owns the wording and the burst grouping.
 * Best-effort: a short timeout, and a failure never reaches the caller.
 */
export async function notifyAdmin(event: { type: 'APPLICATION'; role?: string; name?: string }) {
  const backendUrl = process.env.BACKEND_API_URL;
  const apiKey = process.env.INVITATION_API_KEY;
  if (!backendUrl || !apiKey) return;
  try {
    await fetch(`${backendUrl}/admin/push-notify`, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(3000),
    });
  } catch (err) {
    console.warn('[notifyAdmin] skipped:', err instanceof Error ? err.message : err);
  }
}
