'use client';

import { useState } from 'react';
import { ROLE_COLORS } from '@/lib/roleColors';
import { DAY_MONTH_YEAR, timeAgo } from './timeAgo';

/**
 * Artist profiles an agent built before the artist joined. TORA approves each
 * one before the agent can share the link or have it emailed; rejecting
 * deletes the draft. The backend tells the agent either way.
 *
 * Any change to an approved draft except its calendar and documents brings it
 * back here, so the queue is always "what the artist would be invited to"
 * right now. Approving sends the invitation to the contact email below (not
 * when the agent is no longer verified or on the Agent plan: then the agent
 * shares the link), and the artist can only sign up with that address, so the
 * private contact details are what the decision rests on.
 *
 * Like ModerationView, the page owns the list because it also feeds the tab's
 * count; after an action the list is refetched, not patched.
 */
type Agent = { profileId: string; name: string; avatar: string | null; agencyName: string | null; verifyStatus: string | null; email: string | null };

export type ArtistDraft = {
  status: string;
  createdAt: string;
  profile: {
    id: string; name: string; avatar: string | null; bio: string | null; bioLong: string | null;
    city: string | null; country: string | null; zone: string | null; genres: string[]; label: string | null; playStyles: string[];
    instagram: string | null; soundcloud: string | null; spotify: string | null; residentAdvisor: string | null;
    website: string | null; bandcamp: string | null; mixtape: string | null;
    photos: unknown; pressPhotos: unknown; sets: unknown; releases: unknown; videos: unknown; pastHighlights: unknown;
    updatedAt: string;
  };
  createdBy: Agent | null;
  /** The artist's private details, as an application gives them; approval emails the invitation here. */
  contact: { firstName: string | null; lastName: string | null; phone: string | null; email: string | null } | null;
  /** Claimed drafts only (status=CLAIMED): when the artist accepted, and their verification. */
  claimedAt?: string | null;
  verifyStatus?: string | null;
};

/** Fetch the review queue through an admin proxy endpoint. */
export async function fetchDrafts(endpoint: string): Promise<ArtistDraft[]> {
  const res = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.drafts;
}

// Everything below was typed by an agent, not by us: a link is only a link
// when it is http(s) — never javascript: or data: — and the media fields are
// JSON whose shape this page does not get to assume.
const isWebUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim());
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const urlOf = (v: unknown) => (typeof v === 'string' ? v : (v as { url?: unknown } | null)?.url);
const titleOf = (v: unknown) => {
  const o = (v ?? {}) as { title?: unknown; venue?: unknown; url?: unknown };
  return String(o.title || o.venue || o.url || '').slice(0, 80);
};

const agentColor = ROLE_COLORS.AGENT;

// Contact details were typed by the agent too: only a plain address becomes a
// mailto, only digits (and a leading +) go into a tel: link.
const isEmail = (v: string) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v.trim());
const telOf = (v: string) => v.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');

const LINKS = [
  ['instagram', 'Instagram'], ['soundcloud', 'SoundCloud'], ['spotify', 'Spotify'], ['residentAdvisor', 'RA'],
  ['bandcamp', 'Bandcamp'], ['website', 'Website'], ['mixtape', 'Mix'],
] as const;

function Link({ label, value }: { label: string; value: string }) {
  return isWebUrl(value)
    ? <a href={value.trim()} target="_blank" rel="noopener noreferrer nofollow" className="text-white/80 underline decoration-white/25 hover:text-white">{label}</a>
    : <span className="text-white/60">{label}: {value}</span>;
}

/** Why an approval did not email the artist (200 { artistEmailSkipped }). */
const SKIPPED_EMAIL: Record<string, string> = {
  AGENT_NOT_VERIFIED: "the agent is no longer verified",
  AGENT_PLAN_LAPSED: "the agent's Agent plan has lapsed",
};

export function ArtistDraftsView({ endpoint, drafts, onChange, loadError, hideEmpty, stage }: {
  endpoint: string;
  drafts: ArtistDraft[] | null;
  onChange: (next: ArtistDraft[]) => void;
  /** Past review, read-only (no Approve / Reject): approved and waiting for the artist, or accepted by them. */
  stage?: 'waiting' | 'joined';
  /** Set when the queue itself failed to load, so the view does not sit on "Loading…". */
  loadError?: string | null;
  /** Inside a larger list: an empty queue shows nothing, while a notice or error still does. */
  hideEmpty?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  // Not a failure: an approval that went through without the invitation email.
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // Each draft is one line until opened, like an application row.
  const [shown, setShown] = useState<Record<string, boolean>>({});
  // What an approval refused for: the draft stays in the queue, this says why.
  const [missing, setMissing] = useState<Record<string, string[]>>({});

  const act = async (d: ArtistDraft, action: 'approve' | 'reject') => {
    const by = d.createdBy?.name || 'the agent';
    if (action === 'reject' && !window.confirm(`Reject ${d.profile.name}? The profile is deleted for good and ${by} is told.`)) return;
    setBusy(d.profile.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        // What the admin is approving: a draft edited since it was loaded is refused (DRAFT_CHANGED).
        body: JSON.stringify({ profileId: d.profile.id, action, profileUpdatedAt: d.profile.updatedAt, email: d.contact?.email ?? undefined }),
      });
      const data = await res.json().catch(() => ({}));
      // Edited back into review and lost something the application requires.
      const lacking: string[] | null = data.code !== 'DRAFT_INCOMPLETE' ? null
        : Array.isArray(data.missing) && data.missing.length ? data.missing.map(String) : ['(not named)'];
      setMissing((m) => {
        const next = { ...m };
        if (lacking) next[d.profile.id] = lacking; else delete next[d.profile.id];
        return next;
      });
      // Someone else handled it, or the agent withdrew it: the refetch below shows what is left.
      if (data.code === 'DRAFT_NOT_IN_REVIEW') setError(`${d.profile.name} was no longer waiting for review — the list is refreshed.`);
      else if (data.code === 'DRAFT_CHANGED') setError(`${by} changed ${d.profile.name} after this list was loaded — it is refreshed, check it again before approving.`);
      else if (data.code === 'AGENT_DEPARTING') setError(`${d.profile.name} was not approved: ${by}'s account is being deleted.`);
      // Approved, but the invitation email was held back: the agent shares the link instead.
      else if (res.ok && data.approved && data.artistEmailSkipped) {
        const why = SKIPPED_EMAIL[data.artistEmailSkipped as string] ?? `(${String(data.artistEmailSkipped)})`;
        setNotice(`${d.profile.name} is approved; TORA did not email the artist because ${why}. ${by} shares the invitation link.`);
      }
      else if (!res.ok && !lacking) throw new Error(data.error || `HTTP ${res.status}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
    try { onChange(await fetchDrafts(endpoint)); } catch { /* the error above, or the next load, says enough */ }
    setBusy(null);
  };

  return (
    <div>
      {(error || loadError) && <p className="mb-3 text-sm text-red-400">{error || `Could not load the queue: ${loadError}`}</p>}
      {notice && <p className="mb-3 text-sm text-amber-300">{notice}</p>}
      {!drafts && !loadError && <p className="text-white/40">Loading…</p>}
      {drafts && drafts.length === 0 && !hideEmpty && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-white/40">
          No artist profiles waiting for review.
        </div>
      )}

      {drafts?.map((d) => {
        const p = d.profile;
        const a = d.createdBy;
        const c = d.contact;
        const fullName = [c?.firstName, c?.lastName].filter(Boolean).join(' ');
        const place = [p.city, p.zone, p.country].filter(Boolean).join(' · ');
        // Once each: the same picture is often both a photo and a press photo.
        const pictures = [...new Set([...list(p.photos), ...list(p.pressPhotos)].map(urlOf).filter(isWebUrl))];
        const links = LINKS.filter(([key]) => p[key]).map(([key, label]) => <Link key={key} label={label} value={p[key] as string} />);
        const media = ([['Sets', p.sets], ['Releases', p.releases], ['Videos', p.videos], ['Highlights', p.pastHighlights]] as const)
          .map(([label, v]) => [label, list(v)] as const).filter(([, items]) => items.length);
        // A refused approval opens the draft, so its "Missing" line is seen.
        const expanded = !!shown[p.id] || !!missing[p.id];
        const incomplete = !fullName || !c?.email || !c?.phone;
        return (
          <div key={p.id} className="mb-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setShown((o) => ({ ...o, [p.id]: !expanded }))}
              className="flex w-full items-center gap-3 text-left"
            >
              {isWebUrl(p.avatar)
                // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
                ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                : <div className="h-10 w-10 shrink-0 rounded-lg bg-white/5" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate font-semibold text-white">{p.name}</span>
                  <span className="text-[10px] uppercase" style={{ color: ROLE_COLORS.ARTIST }}>artist</span>
                </div>
                <div className="truncate text-[12px] text-white/45">
                  by {a?.name || 'an agent who no longer exists'}{a?.agencyName ? ` · ${a.agencyName}` : ''}{c?.email ? ` · ${c.email}` : ''}
                </div>
              </div>
              {stage === 'joined'
                ? <span className="shrink-0 rounded border border-emerald-300/40 px-1.5 py-px text-[11px] text-emerald-300">joined{d.claimedAt ? ` ${timeAgo(d.claimedAt)}` : ''}</span>
                : stage === 'waiting'
                ? <span className="shrink-0 rounded border border-amber-300/40 px-1.5 py-px text-[11px] text-amber-300">waiting for the artist</span>
                : incomplete && <span className="shrink-0 rounded border border-red-400/40 px-1.5 py-px text-[11px] text-red-300">details missing</span>}
              <span aria-hidden className="w-4 shrink-0 text-center text-white/40">{expanded ? '−' : '+'}</span>
            </button>

            {expanded && (
            <div className="mt-3 border-t border-white/[0.08] pt-3">
            {stage === 'joined' && (
              <p className="mb-3 text-[13px] text-emerald-200/80">
                {c?.email || 'The artist'} accepted the invitation{d.claimedAt ? ` on ${DAY_MONTH_YEAR.format(new Date(d.claimedAt))}` : ''}: the profile became theirs, with {a?.name || 'the agent'} connected as their agent.
                {d.verifyStatus ? ` Verification: ${d.verifyStatus.toLowerCase().replace(/_/g, ' ')}.` : ''}
              </p>
            )}
            {stage === 'waiting' && (
              <p className="mb-3 text-[13px] text-amber-200/80">
                Approved, waiting for {c?.email || 'the artist'} to accept the invitation. The profile becomes theirs when they sign up with that address, and is deleted if nobody accepts within 90 days.
                {' '}{a?.name || 'The agent'} can share the link again from their roster.
              </p>
            )}
            <div className="mb-3 inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1 text-[12px]" style={{ borderColor: `${agentColor}66`, background: `${agentColor}1a` }}>
              {a?.avatar && isWebUrl(a.avatar) && (
                // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
                <img src={a.avatar} alt="" referrerPolicy="no-referrer" className="h-5 w-5 rounded-full object-cover" />
              )}
              <span className="text-white/60">Added by</span>
              <span className="font-semibold text-white">{a?.name || 'an agent who no longer exists'}</span>
              {a?.agencyName && <span className="text-white/60">· {a.agencyName}</span>}
              {a?.verifyStatus === 'VERIFIED' && <span className="rounded-full px-1.5 text-[10px] font-bold uppercase text-black" style={{ background: agentColor }}>verified</span>}
              {a?.email && <span className="text-white/40">· {a.email}</span>}
            </div>

            <div className="mb-3 grid gap-x-6 gap-y-1 rounded-lg border border-white/15 bg-white/[0.04] p-3 text-[13px] sm:grid-cols-2">
              <p><span className="text-white/45">Name </span><span className="text-white">{fullName || <em className="text-red-300">missing</em>}</span></p>
              <p className="break-all"><span className="text-white/45">Email </span>{c?.email
                ? (isEmail(c.email) ? <a href={`mailto:${c.email.trim()}`} className="text-white underline decoration-white/30">{c.email}</a> : <span className="text-white">{c.email}</span>)
                : <em className="text-red-300">missing</em>}
                <span className="text-white/35"> · the invitation goes here</span></p>
              <p><span className="text-white/45">Phone </span>{c?.phone
                ? (telOf(c.phone).replace('+', '').length >= 5 ? <a href={`tel:${telOf(c.phone)}`} className="text-white underline decoration-white/30">{c.phone}</a> : <span className="text-white">{c.phone}</span>)
                : <em className="text-red-300">missing</em>}</p>
            </div>

            <div className="flex flex-wrap gap-4">
              {isWebUrl(p.avatar)
                // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
                ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="h-24 w-24 shrink-0 rounded-xl object-cover" />
                : <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[11px] text-white/35">no photo</div>}
              <div className="min-w-0 flex-[1_1_260px]">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-lg font-semibold text-white">{p.name}</span>
                  <span className="text-[10px] uppercase" style={{ color: ROLE_COLORS.ARTIST }}>artist</span>
                  <span className="ml-auto text-[12px] text-white/35">started {new Date(d.createdAt).toLocaleDateString()} · edited {new Date(p.updatedAt).toLocaleString()}</span>
                </div>
                {place && <p className="text-white/60">{place}</p>}
                {(p.genres.length > 0 || p.playStyles.length > 0 || p.label) && (
                  <p className="mt-1 text-[13px] text-white/60">
                    {[p.genres.join(', '), p.playStyles.join(', ').toLowerCase().replace(/_/g, ' '), p.label && `label ${p.label}`].filter(Boolean).join(' · ')}
                  </p>
                )}
                {p.bio && <p className="mt-2 whitespace-pre-wrap text-white/85">{p.bio}</p>}
                {p.bioLong && (
                  open[p.id]
                    ? <p className="mt-2 whitespace-pre-wrap text-white/70">{p.bioLong}</p>
                    : <button className="mt-1 text-[12px] text-white/45 underline" onClick={() => setOpen((o) => ({ ...o, [p.id]: true }))}>full bio</button>
                )}
                {links.length > 0 && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">{links}</div>}
              </div>
            </div>

            {pictures.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {pictures.slice(0, 8).map((src) => (
                  <a key={src} href={src} target="_blank" rel="noopener noreferrer nofollow">
                    {/* eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed */}
                    <img src={src} alt="" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                  </a>
                ))}
                {pictures.length > 8 && <span className="self-center text-[12px] text-white/40">+{pictures.length - 8}</span>}
              </div>
            )}

            {media.length > 0 && (
              <div className="mt-3 space-y-0.5 text-[12px] text-white/55">
                {media.map(([label, items]) => (
                  <p key={label}><span className="text-white/40">{label} ({items.length}): </span>{items.slice(0, 4).map(titleOf).filter(Boolean).join(' · ')}</p>
                ))}
              </div>
            )}

            {missing[p.id] && (
              <p className="mt-3 text-[13px] text-red-300">Missing: {missing[p.id].join(', ')} — the agent has to add it before this can be approved.</p>
            )}

            {!stage && (
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                disabled={busy === p.id}
                onClick={() => act(d, 'approve')}
                className="rounded bg-white px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-black disabled:opacity-40"
                style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
              >
                Approve
              </button>
              <button
                disabled={busy === p.id}
                onClick={() => act(d, 'reject')}
                className="rounded border border-red-400/50 px-4 py-1.5 text-xs uppercase tracking-wider text-red-300 disabled:opacity-40"
                style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
              >
                Reject and delete
              </button>
            </div>
            )}
            </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
