'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_COLORS } from '@/lib/roleColors';
import { INSIGHT_PLANS, INSIGHT_ROLES, STEP_LABEL } from '@/lib/insights';
import { Ranking } from './RecapView';

/**
 * Strategic overview of the member app (prod), for decisions rather than
 * daily support: who joins, where they stop, what each role does, where
 * supply and demand meet, what converts to paid, which campaigns bring
 * members who stay. Numbers come from tora-backend /admin/insights (contract
 * in TORA_PROJECT/INSIGHTS_PLAN_2026-12-10.md); test, review and deleted
 * accounts are left out there, and the response says how many.
 *
 * Booking fees below are the amounts members recorded on their deals. No
 * plan prices here: those live in tora-backend pricing.js, tora-app money.js
 * and the tokushoho page only.
 */
const ROLES = INSIGHT_ROLES;
type Role = (typeof ROLES)[number];
type ByRole = Record<Role, number>;

const RANGES = [7, 30, 90, 365] as const;
const PLANS = INSIGHT_PLANS;

type Insights = {
  generatedAt: string;
  range: { from: string; to: string; days: number };
  excluded: number;
  members: {
    accounts: number; profiles: number; byRole: ByRole;
    byPlan: Record<(typeof PLANS)[number], number>;
    newInRange: number; newByWeek: { week: string; accounts: number }[];
  };
  activity: { active7: number; active30: number; byRole30: ByRole; neverReturned: number };
  // inRange is null for steps with no date (profile_complete, paying).
  funnel: { step: string; total: number; inRange: number | null; byRole: ByRole }[];
  marketplace: {
    offersInRange: number; acceptedInRange: number; declinedInRange: number;
    openInRange: number; cancelledInRange: number;
    // accepted / (accepted + declined) of offers made in range; open and cancelled are left out.
    acceptRate: number | null; medianHoursToFirstResponse: number | null;
    bookingsByCountry: { country: string; bookings: number }[];
    feesByCurrency: { currency: string; total: number; bookings: number }[];
  };
  cities: ({ city: string; country: string; bookings: number } & ByRole)[];
  // premium = on Monthly/Yearly now; paying = premium with a Stripe
  // subscription or an App Store purchase; gifted = premium with no payment
  // (founding/launch gifts). paying, not premium, is the revenue signal.
  monetisation: {
    premium: number; paying: number; gifted: number; payingByRole: ByRole;
    byChannel: { stripe: number; appStore: number };
  };
  acquisition: { campaign: string; applied: number; approved: number; signedUp: number; active30: number; paying: number }[];
};

type MemberRow = {
  userId: string; name: string | null; email: string | null; roles: Role[]; plan: string | null;
  city: string | null; country: string | null; createdAt: string; lastLogin: string | null; stage: string;
  counts: { likes: number; connections: number; messages: number; offersSent: number; offersReceived: number; bookings: number; profileViews: number };
};

// total = members matching the filters, before paging.
type MemberPage = { rows: MemberRow[]; total: number; nextCursor: string | null };

const card = 'bg-white/5 border border-white/10 rounded-lg p-5';
const heading = 'text-white/60 text-xs uppercase tracking-wider mb-4';
const selectCls = 'bg-white/5 border border-white/10 text-white text-sm rounded px-3 py-2 focus:outline-none focus:border-infrared/50';
const pill = (on: boolean) =>
  `px-3 py-1.5 rounded text-xs uppercase tracking-wider transition-colors whitespace-nowrap ${on ? 'bg-infrared text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`;

const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('en-US'));
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');

// The backend lists only weeks with sign-ups; quiet weeks are put back as 0
// so a stall shows as a gap, not as weeks that follow each other.
function fillWeeks(listed: { week: string; accounts: number }[], from: string, to: string) {
  const byWeek = new Map(listed.map((w) => [w.week, w.accounts]));
  const step = 7 * 86400000;
  const first = listed.length ? Date.parse(`${listed[0].week}T00:00:00Z`) : NaN;
  const start = Date.parse(from), end = Date.parse(to);
  if (Number.isNaN(first) || Number.isNaN(start) || Number.isNaN(end)) return listed;
  // Walk from the listed week grid, so the filled keys line up with the backend's.
  let t = first - Math.floor((first - start) / step) * step;
  if (t > start) t -= step;
  const out: { week: string; accounts: number }[] = [];
  for (; t <= end && out.length < 60; t += step) {
    const week = new Date(t).toISOString().slice(0, 10);
    out.push({ week, accounts: byWeek.get(week) ?? 0 });
  }
  // A listed week off the grid (should not happen) falls back to the list as sent.
  return out.filter((o) => byWeek.has(o.week)).length === listed.length ? out : listed;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data as T;
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-lg p-4">
      <div className="text-white/60 text-xs uppercase mb-1">{label}</div>
      <div className="text-white text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="text-infrared/70 text-xs">{sub}</div>}
    </div>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-white/60">{label}</span>
      <span className={`${accent ? 'text-infrared' : 'text-white'} tabular-nums`}>{value}</span>
    </div>
  );
}

function Th({ children, onClick, active, right }: { children: React.ReactNode; onClick?: () => void; active?: boolean; right?: boolean }) {
  return (
    <th
      onClick={onClick}
      className={`py-2 px-2 font-normal text-[11px] uppercase tracking-wider whitespace-nowrap ${right ? 'text-right' : 'text-left'} ${onClick ? 'cursor-pointer hover:text-white' : ''} ${active ? 'text-infrared' : 'text-white/40'}`}
    >
      {children}
    </th>
  );
}

const td = 'py-2 px-2 text-white/80 tabular-nums';
const tdR = `${td} text-right`;

function Funnel({ steps }: { steps: Insights['funnel'] }) {
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [scope, setScope] = useState<'total' | 'inRange'>('total');
  const value = (s: Insights['funnel'][number]) => (role === 'ALL' ? s[scope] : s.byRole[role] ?? 0);
  // "Ever" is a share of sign-ups. "In range" counts members whose step first
  // happened in the range, whoever signed up when, so it is no cohort: bars
  // scale to the largest step and no percentage is shown. Undated steps
  // (profile_complete, paying) have no in-range count.
  const top = scope === 'total'
    ? (steps.length ? value(steps[0]) ?? 0 : 0)
    : steps.reduce((m, s) => Math.max(m, value(s) ?? 0), 0);
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="text-white/60 text-xs uppercase tracking-wider mr-auto">Where people stop</div>
        <button className={pill(scope === 'total')} onClick={() => setScope('total')}>Ever</button>
        <button className={pill(scope === 'inRange')} onClick={() => { setScope('inRange'); setRole('ALL'); }}>In range</button>
        <span className="w-2" />
        {(['ALL', ...ROLES] as const).map((r) => (
          <button key={r} className={pill(role === r)} disabled={scope === 'inRange' && r !== 'ALL'} onClick={() => setRole(r)}>
            {r === 'ALL' ? 'All' : r}
          </button>
        ))}
      </div>
      <div className="text-white/30 text-xs mb-3">
        {scope === 'inRange'
          ? 'Members whose step first happened in the range. Per-role split is available for “Ever” only.'
          : role === 'ALL' ? 'Accounts that ever reached each step.' : 'Profiles of this role that ever reached each step (sign-ups count profiles too).'}
      </div>
      <div className="space-y-2">
        {steps.map((s, i) => {
          const v = value(s);
          return (
            <div key={s.step} className="flex items-center gap-3">
              <div className="w-32 md:w-40 shrink-0 text-white/70 text-sm truncate">{STEP_LABEL[s.step] ?? s.step}</div>
              <div className="flex-1 h-3 rounded bg-white/5 overflow-hidden">
                <div className="h-full rounded" style={{ width: top > 0 && v != null ? `${(v / top) * 100}%` : 0, background: role === 'ALL' ? 'rgba(255,51,102,0.7)' : ROLE_COLORS[role] }} />
              </div>
              <div className="w-14 shrink-0 text-right text-white text-sm tabular-nums">{n(v)}</div>
              {/* Steps are counted on their own, not nested (a member can be verified
                  without a complete profile), so only the share of sign-ups is shown. */}
              <div className="w-16 shrink-0 text-right text-white/40 text-xs tabular-nums" title="of sign-ups">
                {v == null ? 'no date' : i === 0 || scope === 'inRange' ? '' : pct(v, top)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type CityKey = 'city' | 'supply' | 'demand' | 'bookings';

function Cities({ rows, days }: { rows: Insights['cities']; days: number }) {
  const [sort, setSort] = useState<CityKey>('supply');
  const sorted = useMemo(() => {
    const withTotals = rows.map((c) => ({ ...c, supply: c.ARTIST + c.AGENT, demand: c.PROMOTER + c.VENUE }));
    return sort === 'city'
      ? withTotals.sort((a, b) => a.city.localeCompare(b.city))
      : withTotals.sort((a, b) => b[sort] - a[sort]);
  }, [rows, sort]);
  return (
    <div className={card}>
      <div className={heading}>Cities · profiles based there (supply = artists + agents, demand = promoters + venues) and shows played there</div>
      {rows.length === 0 ? <div className="text-white/30 text-sm">No data</div> : (
        <div className="overflow-x-auto max-h-[28rem] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#101015]">
              <tr>
                <Th onClick={() => setSort('city')} active={sort === 'city'}>City</Th>
                {ROLES.map((r) => <Th key={r} right>{r.slice(0, 3)}</Th>)}
                <Th right onClick={() => setSort('supply')} active={sort === 'supply'}>Supply</Th>
                <Th right onClick={() => setSort('demand')} active={sort === 'demand'}>Demand</Th>
                <Th right onClick={() => setSort('bookings')} active={sort === 'bookings'}>Bookings · {days}d</Th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((c) => (
                <tr key={`${c.city}|${c.country}`} className="border-t border-white/5">
                  <td className={`${td} whitespace-nowrap`}>{c.city} <span className="text-white/30">{c.country}</span></td>
                  {ROLES.map((r) => <td key={r} className={tdR} style={{ color: c[r] ? ROLE_COLORS[r] : undefined }}>{c[r] || '·'}</td>)}
                  <td className={tdR}>{c.supply}</td>
                  {/* Demand with no supply (or the reverse) is the gap worth acting on. */}
                  <td className={`${tdR} ${c.demand > 0 && c.supply === 0 ? 'text-infrared' : ''}`}>{c.demand}</td>
                  <td className={tdR}>{c.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Members() {
  const [stage, setStage] = useState('');
  const [role, setRole] = useState('');
  const [plan, setPlan] = useState('');
  const [sort, setSort] = useState<'lastLogin' | 'createdAt'>('lastLogin');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<MemberRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  // Typing waits for a pause before it asks the backend (each call scans every member).
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 600);
    return () => clearTimeout(t);
  }, [q]);

  const filters = { sort, limit: '50', stage, role, plan, q: query };

  // A filter change starts a new list; an answer to an older filter is dropped.
  const key = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  const busy = doneKey !== key || loadingMore;
  const currentKey = useRef(key);
  useEffect(() => {
    currentKey.current = key;
    let stale = false;
    getJson<MemberPage>(`/api/admin/insights/members?${key}`)
      .then((d) => { if (!stale) { setRows(d.rows); setCursor(d.nextCursor); setTotal(d.total); setError(null); } })
      .catch((e) => { if (!stale) { setRows([]); setCursor(null); setTotal(null); setError(e.message); } })
      .finally(() => { if (!stale) setDoneKey(key); });
    return () => { stale = true; };
  }, [key]);

  const more = async () => {
    if (!cursor || busy) return;
    setLoadingMore(true);
    try {
      const p = new URLSearchParams(key);
      p.set('cursor', cursor);
      const d = await getJson<MemberPage>(`/api/admin/insights/members?${p}`);
      // The filters changed while this page loaded: it belongs to the old list.
      if (currentKey.current !== key) return;
      // The cursor is an offset over a list that moves as members log in, so a
      // row can come back on the next page: keep the first copy.
      setRows((r) => { const seen = new Set(r.map((m) => m.userId)); return [...r, ...d.rows.filter((m) => !seen.has(m.userId))]; });
      setCursor(d.nextCursor);
    } catch (e) {
      if (currentKey.current === key) setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoadingMore(false);
    }
  };

  const opt = (v: string, label = v) => <option key={v} value={v} className="bg-[#0a0a0a]">{label}</option>;

  return (
    <div className={card}>
      <div className={heading}>Members</div>
      <div className="flex flex-wrap gap-3 mb-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} placeholder="Search name or email" className={`${selectCls} flex-1 min-w-48`} />
        <select value={stage} onChange={(e) => setStage(e.target.value)} className={selectCls}>
          {opt('', 'Any stage')}{Object.entries(STEP_LABEL).map(([k, l]) => opt(k, l))}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} className={selectCls}>
          {opt('', 'All roles')}{ROLES.map((r) => opt(r))}
        </select>
        <select value={plan} onChange={(e) => setPlan(e.target.value)} className={selectCls}>
          {opt('', 'All plans')}{PLANS.map((p) => opt(p))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={selectCls}>
          {opt('lastLogin', 'Last seen')}{opt('createdAt', 'Newest')}
        </select>
      </div>
      {error && <div className="text-red-400 text-sm mb-3">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr><Th>Member</Th><Th>Roles</Th><Th>Plan</Th><Th>City</Th><Th>Stage</Th><Th right>Joined</Th><Th right>Last seen</Th></tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <MemberLine key={m.userId} m={m} open={open === m.userId} onToggle={() => setOpen(open === m.userId ? null : m.userId)} />
            ))}
          </tbody>
        </table>
      </div>
      {!busy && !error && rows.length === 0 && <div className="text-white/30 text-sm mt-3">No members match.</div>}
      <div className="mt-3 flex items-center gap-3">
        {cursor && <button onClick={more} disabled={busy} className="text-infrared text-xs hover:underline disabled:opacity-50">Load more</button>}
        {busy && <span className="text-white/40 text-xs">Loading…</span>}
        {rows.length > 0 && <span className="text-white/30 text-xs ml-auto">{rows.length} of {n(total)}</span>}
      </div>
    </div>
  );
}

function MemberLine({ m, open, onToggle }: { m: MemberRow; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr onClick={onToggle} className="border-t border-white/5 cursor-pointer hover:bg-white/5">
        <td className={`${td} max-w-56`}>
          <div className="truncate text-white">{m.name || '—'}</div>
          <div className="truncate text-white/40 text-xs">{m.email}</div>
        </td>
        <td className={td}>
          <div className="flex gap-1">{m.roles.map((r) => <span key={r} title={r} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: ROLE_COLORS[r] }} />)}</div>
        </td>
        <td className={td}>{m.plan || '—'}</td>
        <td className={`${td} whitespace-nowrap`}>{m.city || '—'}</td>
        <td className={`${td} whitespace-nowrap`}>{STEP_LABEL[m.stage] ?? m.stage}</td>
        <td className={`${tdR} whitespace-nowrap`}>{day(m.createdAt)}</td>
        <td className={`${tdR} whitespace-nowrap`}>{day(m.lastLogin)}</td>
      </tr>
      {open && (
        <tr className="bg-white/[0.03]">
          <td colSpan={7} className="px-2 py-3">
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-white/60">
              <span>Roles: <b className="text-white/80">{m.roles.join(', ') || '—'}</b></span>
              <span>Where: <b className="text-white/80">{[m.city, m.country].filter(Boolean).join(', ') || '—'}</b></span>
              {Object.entries(m.counts).map(([k, v]) => (
                <span key={k}>{k.replace(/([A-Z])/g, ' $1').toLowerCase()}: <b className="text-white/80 tabular-nums">{n(v)}</b></span>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function InsightsView() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // The member list costs a scan of every member, so it loads only when opened.
  const [showMembers, setShowMembers] = useState(false);
  const [doneKey, setDoneKey] = useState<string | null>(null);

  // A failed refresh keeps the last numbers on screen, with the error above them.
  const reqKey = `${days}:${reload}`;
  const loading = doneKey !== reqKey;
  useEffect(() => {
    let stale = false;
    getJson<Insights>(`/api/admin/insights?days=${reqKey.split(':')[0]}`)
      .then((r) => { if (!stale) { setData(r); setError(null); } })
      .catch((e) => { if (!stale) setError(e.message); })
      .finally(() => { if (!stale) setDoneKey(reqKey); });
    return () => { stale = true; };
  }, [reqKey]);

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-white/40 text-xs uppercase tracking-wider mr-1">Last</span>
      {RANGES.map((r) => <button key={r} className={pill(days === r)} onClick={() => setDays(r)}>{r} days</button>)}
      <button onClick={() => setReload((r) => r + 1)} disabled={loading} title="The numbers are recomputed at most once a minute" className="px-3 py-1.5 text-white/50 hover:text-white text-xs uppercase tracking-wider">Refresh</button>
      {data && (
        <span className="md:ml-auto text-white/30 text-xs">
          {data.excluded} test, review and closed accounts left out · {day(data.range.from)} → {day(data.range.to)} · generated {new Date(data.generatedAt).toLocaleString('en-GB')}
        </span>
      )}
    </div>
  );

  if (!data) {
    return (
      <div className="space-y-6">
        {header}
        {error ? <div className="text-red-400 text-sm">Could not load insights: {error}</div> : <div className="text-white/40 text-sm">Loading…</div>}
      </div>
    );
  }

  const { members, activity, funnel, marketplace: mk, cities, monetisation: money, acquisition } = data;
  const reached = (step: string) => funnel.find((s) => s.step === step)?.byRole;
  const offersByRole = reached('first_offer');
  const bookingsByRole = reached('first_booking');
  const weeks = fillWeeks(members.newByWeek, data.range.from, data.range.to);
  const weekMax = weeks.reduce((m, w) => Math.max(m, w.accounts), 0);

  return (
    <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
      {header}
      {error && <div className="text-red-400 text-sm">Refresh failed: {error} — showing the last loaded numbers.</div>}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Kpi label="Accounts" value={n(members.accounts)} sub={`${n(members.profiles)} profiles`} />
        <Kpi label="Seen in 30d" value={n(activity.active30)} sub={`${pct(activity.active30, members.accounts)} · ${n(activity.active7)} in 7d`} />
        <Kpi label="Paying" value={n(money.paying)} sub={`${n(money.gifted)} gifted · ${n(money.premium)} Premium`} />
        <Kpi label={`New · ${data.range.days}d`} value={n(members.newInRange)} sub={`${n(activity.neverReturned)} never came back (all time)`} />
        <Kpi label="Accept rate" value={mk.acceptRate == null ? '—' : `${Math.round(mk.acceptRate * 100)}%`} sub={`of ${n(mk.acceptedInRange + mk.declinedInRange)} answered · ${n(mk.openInRange)} open`} />
      </div>

      <Funnel steps={funnel} />

      <div className={card}>
        <div className={heading}>By role</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr><Th>Role</Th><Th right>Profiles</Th><Th right>Seen in 30d</Th><Th right>Paying</Th><Th right>In an offer</Th><Th right>Booked</Th></tr>
            </thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r} className="border-t border-white/5">
                  <td className={td}><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: ROLE_COLORS[r] }} />{r}</td>
                  <td className={tdR}>{n(members.byRole[r])}</td>
                  <td className={tdR}>{n(activity.byRole30[r])}</td>
                  <td className={tdR}>{n(money.payingByRole[r])}</td>
                  <td className={tdR}>{n(offersByRole?.[r])}</td>
                  <td className={tdR}>{n(bookingsByRole?.[r])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-white/30 text-xs mt-3">Profiles, in an offer and booked count profiles (one account can hold several roles; an offer counts for both sides, sent or received), all time. Seen and paying count accounts. “Seen” is the last login or app use, refreshed at most every 6 hours.</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={card}>
          <div className={heading}>Plans · paying vs gifted</div>
          {/* The revenue signal: of the members on Premium now, how many actually pay. */}
          <div className="mb-1 flex h-3 rounded overflow-hidden bg-white/5" title={`${money.paying} paying · ${money.gifted} gifted`}>
            <div className="bg-infrared" style={{ width: money.premium > 0 ? `${(money.paying / money.premium) * 100}%` : 0 }} />
            <div className="bg-white/25" style={{ width: money.premium > 0 ? `${(money.gifted / money.premium) * 100}%` : 0 }} />
          </div>
          <div className="mb-4 text-xs text-white/50">
            <span className="text-infrared">{n(money.paying)} pay</span> · {n(money.gifted)} gifted · {pct(money.paying, money.premium)} of Premium pays
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {PLANS.map((p) => <div key={p} className="flex justify-between"><span className="text-white/60">{p}</span><span className="text-white tabular-nums">{n(members.byPlan[p])}</span></div>)}
            <Row label="Premium now" value={n(money.premium)} />
            <Row label="Paying" value={n(money.paying)} accent />
            <Row label="Gifted (no payment)" value={n(money.gifted)} />
            <Row label="Paid on the web" value={n(money.byChannel.stripe)} />
            <Row label="Paid in the App Store" value={n(money.byChannel.appStore)} />
          </div>
        </div>
        <div className={card}>
          <div className={heading}>New accounts per week</div>
          {weeks.length === 0 ? <div className="text-white/30 text-sm">No data</div> : (
            <div className="flex gap-1 h-32">
              {weeks.map((w) => (
                <div key={w.week} className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0" title={`Week of ${w.week}: ${w.accounts}`}>
                  <div className="text-white/50 text-[10px] tabular-nums">{w.accounts || ''}</div>
                  <div className="w-full bg-infrared/60 rounded-t" style={{ height: `${weekMax > 0 ? Math.max(2, (w.accounts / weekMax) * 75) : 0}%` }} />
                  <div className="text-white/30 text-[10px] truncate w-full text-center">{w.week.slice(5)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Cities rows={cities} days={data.range.days} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={card}>
          <div className={heading}>Marketplace · last {data.range.days} days</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm mb-5">
            <Row label="Offers" value={n(mk.offersInRange)} />
            <Row label="Accepted" value={n(mk.acceptedInRange)} />
            <Row label="Declined" value={n(mk.declinedInRange)} />
            <Row label="Still open" value={n(mk.openInRange)} />
            <Row label="Cancelled" value={n(mk.cancelledInRange)} />
            <Row label="Median first reply" value={mk.medianHoursToFirstResponse == null ? '—' : `${mk.medianHoursToFirstResponse.toFixed(1)} h`} />
          </div>
          <div className="text-white/40 text-[11px] uppercase tracking-wider mb-2">Recorded fees by currency</div>
          {mk.feesByCurrency.length === 0 ? <div className="text-white/30 text-sm">No bookings with a fee yet</div> : (
            <div className="space-y-1 text-sm">
              {mk.feesByCurrency.map((f) => (
                <div key={f.currency} className="flex justify-between">
                  <span className="text-white/60">{f.currency} · {n(f.bookings)} bookings</span>
                  <span className="text-white tabular-nums">{f.total.toLocaleString('en-US', { maximumFractionDigits: 0 })} {f.currency}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <Ranking title={`Bookings by country · last ${data.range.days} days`} data={mk.bookingsByCountry.map((c) => [c.country, c.bookings])} />
      </div>

      <div className={card}>
        <div className={heading}>Campaigns · from application to paying</div>
        {acquisition.length === 0 ? <div className="text-white/30 text-sm">No tagged campaigns yet</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr><Th>Campaign</Th><Th right>Applied</Th><Th right>Approved</Th><Th right>Signed up</Th><Th right>Seen in 30d</Th><Th right>Paying</Th></tr>
              </thead>
              <tbody>
                {acquisition.map((a) => (
                  <tr key={a.campaign} className="border-t border-white/5">
                    <td className={td}>{a.campaign}</td>
                    <td className={tdR}>{n(a.applied)}</td>
                    <td className={tdR}>{n(a.approved)}</td>
                    <td className={tdR}>{n(a.signedUp)} <span className="text-white/30 text-xs">{pct(a.signedUp, a.applied)}</span></td>
                    <td className={tdR}>{n(a.active30)}</td>
                    <td className={tdR}>{n(a.paying)} <span className="text-white/30 text-xs">{pct(a.paying, a.signedUp)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showMembers ? <Members /> : (
        <button onClick={() => setShowMembers(true)} className={`${card} w-full text-left text-white/60 text-xs uppercase tracking-wider hover:text-white`}>
          Members · open the list →
        </button>
      )}
    </div>
  );
}
