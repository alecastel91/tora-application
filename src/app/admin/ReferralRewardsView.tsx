'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Referral rewards (tora-backend utils/referralReward): one free month for a
 * member whose invited friend makes a first real Premium payment. Held 14
 * days (a refund or dispute in that window voids it), then CONFIRMED; a
 * friend paying with the inviter's own card lands in REVIEW instead.
 * Support can approve a REVIEW back into the hold, or void anything not
 * applied yet.
 */
type Person = { email: string; name: string | null } | null;
type Reward = {
  id: string; status: string; source: string; paidAt: string; confirmAt: string; months: number;
  appliedAt: string | null; appliedVia: string | null; note: string | null; refereeName: string | null;
  inviter: Person; referee: Person;
};

const FILTERS = ['ALL', 'REVIEW', 'HELD', 'CONFIRMED', 'VOID'] as const;
// Needs a decision first, then the ones still moving, then the settled ones.
const RANK: Record<string, number> = { REVIEW: 0, HELD: 1, CONFIRMED: 2, VOID: 3 };
const TONE: Record<string, string> = {
  REVIEW: 'text-amber-300', HELD: 'text-blue-300', CONFIRMED: 'text-emerald-300', VOID: 'text-white/40',
};
const day = (v: string | null) => (v ? new Date(v).toLocaleDateString() : '—');
const who = (p: Person, fallback?: string | null) => (p ? `${p.name || '—'} · ${p.email}` : fallback ? `${fallback} · account deleted` : '—');

export function ReferralRewardsView() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [rewards, setRewards] = useState<Reward[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Only the latest load may write: a quick filter change must not be
  // overwritten by the slower answer for the previous one.
  const seq = useRef(0);
  const load = async (f = filter) => {
    const mine = ++seq.current;
    setError(null);
    try {
      const res = await fetch(`/api/admin/referral-rewards${f === 'ALL' ? '' : `?status=${f}`}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (mine !== seq.current) return;
      setRewards([...(data.rewards as Reward[])].sort((a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9)));
    } catch (e) { if (mine === seq.current) setError(e instanceof Error ? e.message : 'Failed to load'); }
  };
  // Reload whenever the filter changes; load only calls state setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(filter); }, [filter]);

  const act = async (r: Reward, action: 'void' | 'approve') => {
    const what = action === 'void' ? 'Cancel this reward' : 'Approve this reward (it goes back into the 14-day hold)';
    if (busy || !confirm(`${what}?\n\nInviter: ${who(r.inviter)}\nFriend: ${who(r.referee, r.refereeName)}`)) return;
    setBusy(r.id);
    try {
      const res = await fetch(`/api/admin/referral-rewards/${r.id}/${action}`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await load();
    } catch (e) { alert(`Not done: ${e instanceof Error ? e.message : e}`); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded text-xs uppercase tracking-wider border ${filter === f ? 'bg-white/10 text-white border-white/20' : 'text-white/50 border-white/10 hover:text-white'}`}>
            {f === 'ALL' ? 'All' : f === 'REVIEW' ? 'Needs review' : f.charAt(0) + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>
      <p className="text-white/40 text-xs">One free month for the inviter when an invited friend makes a first real Premium payment. Held 14 days (a refund or dispute voids it), then confirmed. A friend paying with the inviter&rsquo;s own card needs review.</p>
      {error && <p className="text-red-300 text-sm">{error}</p>}
      {!error && !rewards && <p className="text-white/50 text-sm">Loading…</p>}
      {rewards && rewards.length === 0 && <p className="text-white/50 text-sm">No referral rewards{filter === 'ALL' ? ' yet' : ' with this status'}.</p>}
      {rewards && rewards.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-white/40 uppercase tracking-wider">
              <tr><th className="text-left py-1">Status</th><th className="text-left">Inviter</th><th className="text-left">Friend</th><th className="text-left">Paid</th><th className="text-left">Confirms</th><th className="text-left">Applied</th><th className="text-left">Note</th><th /></tr>
            </thead>
            <tbody>
              {rewards.map((r) => (
                <tr key={r.id} className="border-t border-white/5 text-white/80 align-top">
                  <td className={`py-2 font-semibold ${TONE[r.status] || ''}`}>{r.status}<div className="text-white/40 font-normal">{r.months} mo · {r.source}</div></td>
                  <td className="py-2 pr-3">{who(r.inviter)}</td>
                  <td className="py-2 pr-3">{who(r.referee, r.refereeName)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{day(r.paidAt)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{r.status === 'HELD' || r.status === 'REVIEW' ? day(r.confirmAt) : '—'}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{r.appliedAt ? `${day(r.appliedAt)}${r.appliedVia ? ` · ${r.appliedVia}` : ''}` : r.status === 'CONFIRMED' ? 'Banked' : '—'}</td>
                  <td className="py-2 pr-3 text-white/50">{r.note || ''}</td>
                  <td className="py-2 whitespace-nowrap text-right">
                    {r.status === 'REVIEW' && (
                      <button type="button" disabled={busy !== null} onClick={() => act(r, 'approve')} className="mr-2 px-2 py-1 rounded border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50">Approve</button>
                    )}
                    {r.status !== 'VOID' && !r.appliedAt && (
                      <button type="button" disabled={busy !== null} onClick={() => act(r, 'void')} className="px-2 py-1 rounded border border-red-500/30 text-red-300 hover:bg-red-500/10 disabled:opacity-50">Void</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
