'use client';

import { useState } from 'react';
import { roleColor } from '@/lib/roleColors';
import { roleName } from '@/lib/roleName';
import { timeAgo } from './timeAgo';
import { instagramUrl } from './instagramUrl';
import { TH, TD, HEAD, initials } from './ui';

/**
 * Verification queue — Phase 1 of the @tora.verify identity challenge.
 * Match the code a member DM'd to @tora.verify against the row here, glance
 * at the claimed Instagram handle, then Verify or Reject. A rejected member
 * can fix their profile and request a new code; it comes back here.
 *
 * The page owns the list because it also feeds the nav count; after an
 * action the list is refetched, not patched.
 */
export type PendingProfile = {
  id: string;
  name: string;
  role: string;
  instagram: string | null;
  verifyStatus: 'CODE_ISSUED' | 'PENDING_REVIEW';
  verifyCode: string | null;
  verifyCodeIssuedAt: string | null;
  updatedAt: string;
  user: { email: string; lastLogin: string | null };
};

const ENDPOINT = '/api/admin/verification/queue';

export async function fetchVerificationQueue(): Promise<PendingProfile[]> {
  const res = await fetch(ENDPOINT, { credentials: 'include', cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.pending || [];
}

const dmSent = (p: PendingProfile) => p.verifyStatus === 'PENDING_REVIEW';

export function VerificationView({ queue, onChange, loadError, isDesktop }: {
  queue: PendingProfile[] | null;
  onChange: (next: PendingProfile[]) => void;
  /** Set when the queue itself failed to load, so the view does not sit on "Loading…". */
  loadError?: string | null;
  isDesktop: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (p: PendingProfile, action: 'verify' | 'reject') => {
    if (busy) return;
    if (action === 'reject' && !window.confirm(`Reject verification for ${p.name}? They can fix their profile and request a new code.`)) return;
    setBusy(p.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/verification/${p.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reviewedBy: 'dashboard' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to ${action}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to ${action}`);
    }
    try { onChange(await fetchVerificationQueue()); } catch { /* the next load says enough */ }
    setBusy(null);
  };

  const instagram = (p: PendingProfile) => (p.instagram
    ? <a href={instagramUrl(p.instagram)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-infrared hover:underline">{p.instagram}</a>
    : <span className="text-amber-300/80">no Instagram on profile</span>);

  const avatar = (p: PendingProfile) => (
    <div className="grid h-8 w-8 flex-none place-items-center rounded-full border border-white/10 bg-white/[0.06] text-xs text-white/60" style={HEAD}>
      {initials(p.name)}
    </div>
  );

  const roleDot = (role: string) => <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ backgroundColor: roleColor(role) }} />;

  const status = (p: PendingProfile) => (
    <span className={dmSent(p) ? 'text-white' : 'text-white/55'}>
      {dmSent(p) && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-infrared align-middle" />}
      {dmSent(p) ? 'Says DM sent' : 'Code issued'}
    </span>
  );

  const code = (p: PendingProfile) => (
    <code className="whitespace-nowrap rounded-md border border-white/15 bg-black/60 px-2 py-1 text-sm tracking-[0.15em] text-white">{p.verifyCode || '—'}</code>
  );

  const buttons = (p: PendingProfile) => (
    <div className="flex items-center justify-end gap-1.5">
      <button
        onClick={() => decide(p, 'verify')}
        disabled={busy !== null}
        className="h-8 whitespace-nowrap rounded-lg bg-infrared px-3.5 text-sm uppercase tracking-wider text-white transition-colors hover:bg-infrared/90 disabled:opacity-50"
        style={HEAD}
      >
        {busy === p.id ? '…' : 'Verify'}
      </button>
      <button
        onClick={() => decide(p, 'reject')}
        disabled={busy !== null}
        className="h-8 whitespace-nowrap rounded-lg border border-white/15 px-3.5 text-sm uppercase tracking-wider text-white/80 transition-colors hover:bg-white/5 disabled:opacity-50"
        style={HEAD}
      >
        Reject
      </button>
    </div>
  );

  const waiting = queue?.filter(dmSent).length ?? 0;

  return (
    <>
      <div className="mb-4 hidden items-baseline gap-3 md:flex">
        <h1 className="text-[26px] font-bold uppercase tracking-wider" style={HEAD}>Verification</h1>
        {queue && <span className="text-sm text-white/35">{queue.length} open · {waiting} say the DM is sent</span>}
      </div>

      {(error || loadError) && <p className="mb-3 text-sm text-red-400">{error || `Could not load the queue: ${loadError}`}</p>}
      {!queue && !loadError && <p className="py-12 text-center text-white/40">Loading…</p>}
      {queue && queue.length === 0 && <div className="py-12 text-center text-white/50">Nothing waiting for verification</div>}

      {queue && queue.length > 0 && (isDesktop ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-widest text-white/35">
                <th className={TH}>Profile</th>
                <th className={TH}>Role</th>
                <th className={TH}>Instagram</th>
                <th className={TH}>Code</th>
                <th className={`${TH} hidden lg:table-cell`}>Requested</th>
                <th className={TH}>Status</th>
                <th className="border-b border-white/[0.08] pb-2" />
              </tr>
            </thead>
            <tbody>
              {queue.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.03]">
                  <td className={TD}>
                    <div className="flex min-w-0 max-w-[240px] items-center gap-2.5">
                      {avatar(p)}
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{p.name}</div>
                        <div className="truncate text-xs text-white/40">{p.user.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className={TD}><div className="flex items-center gap-1.5 text-sm text-white/65">{roleDot(p.role)}{roleName(p.role)}</div></td>
                  <td className={`${TD} text-sm`}>{instagram(p)}</td>
                  <td className={TD}>{code(p)}</td>
                  <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 lg:table-cell`}>
                    {timeAgo(p.verifyCodeIssuedAt)}
                    <div className="text-xs text-white/35">last active {timeAgo(p.user.lastLogin)}</div>
                  </td>
                  <td className={`${TD} whitespace-nowrap text-sm`}>{status(p)}</td>
                  <td className="border-b border-white/[0.08] py-2.5 pl-2.5">{buttons(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          {queue.map((p) => (
            <div key={p.id} className="border-b border-white/[0.08] py-3">
              <div className="flex items-center gap-3">
                {avatar(p)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {roleDot(p.role)}
                    <span className="truncate font-semibold">{p.name}</span>
                  </div>
                  <div className="truncate text-xs text-white/40">{[roleName(p.role), p.user.email].join(' · ')}</div>
                </div>
                {code(p)}
              </div>
              <div className="mt-1.5 truncate pl-11 text-sm">{instagram(p)}<span className="text-white/40"> · {timeAgo(p.verifyCodeIssuedAt)}</span></div>
              <div className="mt-2 flex items-center gap-3 pl-11 text-sm">
                <div className="min-w-0 flex-1 truncate">{status(p)}</div>
                {buttons(p)}
              </div>
            </div>
          ))}
        </div>
      ))}

      <p className="mt-8 text-xs leading-relaxed text-white/30">
        Match the code against the @tora.verify Instagram inbox. Verify only when the DM came from the claimed
        handle (tap it to compare). Rejected members can fix their profile and request a new code.
      </p>
    </>
  );
}
