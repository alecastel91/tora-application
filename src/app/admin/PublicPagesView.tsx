'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { roleColor } from '@/lib/roleColors';
import { roleName } from '@/lib/roleName';
import { timeAgo } from './timeAgo';
import { TH, TD, HEAD, BODY, initials } from './ui';

/**
 * Every public page (torahub.io/@slug): the live ones, and the ones a member
 * switched on that are not live yet, with the reason. A live row opens the page.
 * Views are not counted: the backend stores in-app profile views only.
 */
type PublicPage = {
  profileId: string;
  name: string;
  role: string;
  promoterKind: string | null;
  city: string | null;
  country: string | null;
  avatar: string | null;
  slug: string;
  verifyStatus: string | null;
  updatedAt: string;
  email: string | null;
  /** PENDING only: why the page is not live (publishProblem). */
  problem?: string;
};

type Tab = 'LIVE' | 'PENDING';
const TABS: [Tab, string][] = [['LIVE', 'Live'], ['PENDING', 'Not live yet']];

const PROBLEM: Record<string, string> = {
  VERIFICATION_REQUIRED: 'Not verified yet',
  ROLE_NOT_PUBLIC: 'Role has no public page',
  PROFILE_UNAVAILABLE: 'Profile unavailable',
};

const isWebUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim());

async function fetchPages(status: Tab): Promise<PublicPage[]> {
  const res = await fetch(`/api/admin/public-pages?status=${status}`, { credentials: 'include', cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.pages || [];
}

export function PublicPagesView({ isDesktop }: { isDesktop: boolean }) {
  const [tab, setTab] = useState<Tab>('LIVE');
  const [pages, setPages] = useState<Record<Tab, PublicPage[] | null>>({ LIVE: null, PENDING: null });
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search).trim().toLowerCase();

  // Both lists on open, so both tab counts are right from the start.
  useEffect(() => {
    let cancelled = false;
    for (const [t] of TABS) {
      fetchPages(t)
        .then((rows) => { if (!cancelled) setPages((p) => ({ ...p, [t]: rows })); })
        .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    }
    return () => { cancelled = true; };
  }, []);

  const shown = useMemo(() => (pages[tab] || []).filter((p) => !query
    || [p.name, p.slug, p.email, p.city, p.country, roleName(p.role)].some((v) => v?.toLowerCase().includes(query))), [pages, tab, query]);

  const href = (p: PublicPage) => `/@${encodeURIComponent(p.slug)}`;
  const place = (p: PublicPage) => [p.city, p.country].filter(Boolean).join(', ');
  const status = (p: PublicPage) => (p.problem
    ? <span className="text-amber-300/90">{PROBLEM[p.problem] || p.problem}</span>
    : <span className="text-white/55">Live</span>);
  const avatar = (p: PublicPage) => (isWebUrl(p.avatar)
    // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
    ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="h-8 w-8 flex-none rounded-full object-cover" />
    : <div className="grid h-8 w-8 flex-none place-items-center rounded-full border border-white/10 bg-white/[0.06] text-xs text-white/60" style={HEAD}>{initials(p.name)}</div>);
  const role = (p: PublicPage) => (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ backgroundColor: roleColor(p.role) }} />
      {roleName(p.role)}
    </span>
  );
  const loading = pages[tab] === null && !error;

  return (
    <>
      <div className="mb-4 hidden items-baseline gap-3 md:flex">
        <h1 className="text-[26px] font-bold uppercase tracking-wider" style={HEAD}>Public pages</h1>
        <span className="text-sm text-white/35">torahub.io/@name</span>
      </div>

      <div className="-mx-4 mb-3.5 flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-white/[0.08] px-4 md:mx-0 md:px-0" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm uppercase tracking-wider md:px-3 ${tab === t ? 'border-infrared text-white' : 'border-transparent text-white/50 hover:text-white'}`}
            style={HEAD}
          >
            {label}
            <span className={`ml-1.5 text-xs ${tab === t ? 'text-white' : 'text-white/35'}`} style={BODY}>{pages[t]?.length ?? '…'}</span>
          </button>
        ))}
      </div>

      <input
        type="search"
        placeholder="Search name, address, email, city"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-3.5 h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder-white/35 focus:border-white/30 focus:outline-none"
      />

      {error && <p className="mb-3 text-sm text-red-400">Could not load the public pages: {error}</p>}
      {loading && <p className="py-12 text-center text-white/40">Loading…</p>}
      {!loading && pages[tab] && shown.length === 0 && (
        <div className="py-12 text-center text-white/50">{tab === 'LIVE' ? 'No live public pages' : 'Nobody is waiting for their page'}</div>
      )}

      {shown.length > 0 && (isDesktop ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-widest text-white/35">
                <th className={TH}>Profile</th>
                <th className={TH}>Role</th>
                <th className={`${TH} hidden 2xl:table-cell`}>City</th>
                <th className={TH}>Page</th>
                <th className={`${TH} hidden lg:table-cell`}>Updated</th>
                <th className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.profileId} onClick={p.problem ? undefined : () => window.open(href(p), '_blank', 'noopener')} className={p.problem ? '' : 'cursor-pointer hover:bg-white/[0.03]'}>
                  <td className={TD}>
                    <div className="flex min-w-0 max-w-[260px] items-center gap-2.5">
                      {avatar(p)}
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{p.name}</div>
                        <div className="truncate text-xs text-white/40">{p.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className={`${TD} text-sm text-white/65`}>{role(p)}</td>
                  <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 2xl:table-cell`}>{place(p)}</td>
                  <td className={`${TD} text-sm`}>
                    {p.problem
                      ? <span className="text-white/40">@{p.slug}</span>
                      : <a href={href(p)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-infrared hover:underline">@{p.slug} ↗</a>}
                  </td>
                  <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 lg:table-cell`}>{timeAgo(p.updatedAt)}</td>
                  <td className={`${TD} whitespace-nowrap text-sm`}>{status(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          {shown.map((p) => {
            const body = (
              <>
                {avatar(p)}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="truncate text-xs text-white/40">{[roleName(p.role), p.city, timeAgo(p.updatedAt)].filter(Boolean).join(' · ')}</div>
                  <div className="mt-0.5 truncate text-xs"><span className={p.problem ? 'text-white/40' : 'text-infrared'}>@{p.slug}</span>{p.problem && <> · {status(p)}</>}</div>
                </div>
                {!p.problem && <span aria-hidden className="text-white/35">↗</span>}
              </>
            );
            const row = 'flex items-center gap-3 border-b border-white/[0.08] py-3';
            // A page that is not live yet would open on "not found": no link.
            return p.problem
              ? <div key={p.profileId} className={row}>{body}</div>
              : <a key={p.profileId} href={href(p)} target="_blank" rel="noopener noreferrer" className={row}>{body}</a>;
          })}
        </div>
      ))}
    </>
  );
}
