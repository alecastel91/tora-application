'use client';

import { useState } from 'react';
import { ROLE_COLORS } from '@/lib/roleColors';
import { DAY_MONTH_YEAR } from './timeAgo';
import { HEAD, initials, box } from './ui';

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

/** Where a draft is: in review, approved and waiting for the artist, or accepted by them. */
export type DraftStage = 'review' | 'waiting' | 'joined';

export const DRAFT_STAGE_LABEL: Record<DraftStage, string> = {
  review: 'Pending',
  waiting: 'Invited',
  joined: 'Signed up',
};

/** The date a draft sorts and shows by: when the artist joined, else when the agent started it. */
export const draftDate = (d: ArtistDraft) => d.claimedAt || d.createdAt;

/**
 * One draft in full: the decision (in review), where it stands (after), who
 * added it, the artist's private contact and the profile as the agent built
 * it. Opens in the admin's detail panel, or under a row on /beta-admin.
 */
export function DraftDetail({ draft: d, stage, endpoint, onChange, onNotice }: {
  draft: ArtistDraft;
  stage: DraftStage;
  endpoint: string;
  /** The review queue after an action, refetched. */
  onChange: (next: ArtistDraft[]) => void | Promise<void>;
  /** What to say once the draft has left the list (approved without the email, or already handled): the caller shows it. */
  onNotice: (text: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  // What an approval refused for: the draft stays in the queue, this says why.
  const [missing, setMissing] = useState<string[] | null>(null);

  const p = d.profile;
  const a = d.createdBy;
  const c = d.contact;
  const by = a?.name || 'the agent';

  const act = async (action: 'approve' | 'reject') => {
    if (action === 'reject' && !window.confirm(`Reject ${p.name}? The profile is deleted for good and ${by} is told.`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        // What the admin is approving: a draft edited since it was loaded is refused (DRAFT_CHANGED).
        body: JSON.stringify({ profileId: p.id, action, profileUpdatedAt: p.updatedAt, email: c?.email ?? undefined }),
      });
      const data = await res.json().catch(() => ({}));
      // Edited back into review and lost something the application requires.
      const lacking: string[] | null = data.code !== 'DRAFT_INCOMPLETE' ? null
        : Array.isArray(data.missing) && data.missing.length ? data.missing.map(String) : ['(not named)'];
      setMissing(lacking);
      // Someone else handled it, or the agent withdrew it: the refetch below shows what is left.
      // The refresh takes it off the list, and this panel with it: say it where it outlives both.
      if (data.code === 'DRAFT_NOT_IN_REVIEW') onNotice(`${p.name} was no longer waiting for review — the list is refreshed.`);
      else if (data.code === 'DRAFT_CHANGED') setError(`${by} changed ${p.name} after this list was loaded — it is refreshed, check it again before approving.`);
      else if (data.code === 'AGENT_DEPARTING') setError(`${p.name} was not approved: ${by}'s account is being deleted.`);
      // Approved, but the invitation email was held back: the agent shares the link instead.
      else if (res.ok && data.approved && data.artistEmailSkipped) {
        const why = SKIPPED_EMAIL[data.artistEmailSkipped as string] ?? `(${String(data.artistEmailSkipped)})`;
        onNotice(`${p.name} is approved; TORA did not email the artist because ${why}. ${by} shares the invitation link.`);
      }
      else if (!res.ok && !lacking) throw new Error(data.error || `HTTP ${res.status}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
    try { await onChange(await fetchDrafts(endpoint)); } catch { /* the error above, or the next load, says enough */ }
    setBusy(false);
  };

  const fullName = [c?.firstName, c?.lastName].filter(Boolean).join(' ');
  const place = [p.city, p.zone, p.country].filter(Boolean).join(' · ');
  // Once each: the same picture is often both a photo and a press photo.
  const pictures = [...new Set([...list(p.photos), ...list(p.pressPhotos)].map(urlOf).filter(isWebUrl))];
  const links = LINKS.filter(([key]) => p[key]).map(([key, label]) => <Link key={key} label={label} value={p[key] as string} />);
  const media = ([['Sets', p.sets], ['Releases', p.releases], ['Videos', p.videos], ['Highlights', p.pastHighlights]] as const)
    .map(([label, v]) => [label, list(v)] as const).filter(([, items]) => items.length);
  const btn = 'h-10 flex-1 rounded-lg text-sm uppercase tracking-wider disabled:opacity-50';
  const missingText = <em className="not-italic text-red-300">missing</em>;

  return (
    <div className="text-sm">
      {error && <p className="mb-3 text-red-400">{error}</p>}

      {stage === 'review' && box('Next step: decision', (
        <>
          {missing && <p className="mb-3 text-red-300">Missing: {missing.join(', ')} — the agent has to add it before this can be approved.</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => act('approve')} className={`${btn} bg-infrared text-white hover:bg-infrared/90`} style={HEAD}>Approve</button>
            <button disabled={busy} onClick={() => act('reject')} className={`${btn} border border-white/15 text-white/80 hover:bg-white/5`} style={HEAD}>Reject and delete</button>
          </div>
          <p className="mt-3 text-[13px] text-white/45">Approving emails the invitation to {c?.email || 'the artist'}; they can only sign up with that address.</p>
        </>
      ))}
      {stage === 'waiting' && box('Invitation sent', (
        <p className="text-white/70">
          Approved, waiting for {c?.email || 'the artist'} to accept. The profile becomes theirs when they sign up with that address, and is deleted if nobody accepts within 90 days.
          {' '}{a?.name || 'The agent'} can share the link again from their roster.
        </p>
      ))}
      {stage === 'joined' && box('Status', (
        <p className="text-white/70">
          Signed up{d.claimedAt ? ` ${DAY_MONTH_YEAR.format(new Date(d.claimedAt))}` : ''}: the profile became theirs, with {a?.name || 'the agent'} connected as their agent.
          {d.verifyStatus ? ` Verification: ${d.verifyStatus.toLowerCase().replace(/_/g, ' ')}.` : ''}
        </p>
      ))}

      {box('Added by', (
        <div className="flex items-center gap-2.5">
          {a?.avatar && isWebUrl(a.avatar)
            // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
            ? <img src={a.avatar} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover" />
            : <span className="h-8 w-8 rounded-full" style={{ background: `${agentColor}33` }} />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-white">{a?.name || 'an agent who no longer exists'}</span>
              {a?.verifyStatus === 'VERIFIED' && <span className="rounded-full px-1.5 text-[10px] font-bold uppercase text-black" style={{ background: agentColor }}>verified</span>}
            </div>
            <div className="truncate text-xs text-white/45">{[a?.agencyName, a?.email].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
      ))}

      {box('Artist contact', (
        <dl className="grid grid-cols-[104px_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-white/40">Legal name</dt><dd className="break-words text-white">{fullName || missingText}</dd>
          <dt className="text-white/40">Email</dt>
          <dd className="break-all text-white">{c?.email
            ? (isEmail(c.email) ? <a href={`mailto:${c.email.trim()}`} className="hover:underline">{c.email}</a> : c.email)
            : missingText}</dd>
          <dt className="text-white/40">Phone</dt>
          <dd className="text-white">{c?.phone
            ? (telOf(c.phone).replace('+', '').length >= 5 ? <a href={`tel:${telOf(c.phone)}`} className="hover:underline">{c.phone}</a> : c.phone)
            : missingText}</dd>
        </dl>
      ))}

      {box('Profile', (
        <div className="space-y-2">
          {place && <p className="text-white/70">{place}</p>}
          {(p.genres.length > 0 || p.playStyles.length > 0 || p.label) && (
            <p className="text-[13px] text-white/60">
              {[p.genres.join(', '), p.playStyles.join(', ').toLowerCase().replace(/_/g, ' '), p.label && `label ${p.label}`].filter(Boolean).join(' · ')}
            </p>
          )}
          {p.bio && <p className="whitespace-pre-wrap text-white/85">{p.bio}</p>}
          {p.bioLong && (bioOpen
            ? <p className="whitespace-pre-wrap text-white/70">{p.bioLong}</p>
            : <button className="text-[12px] text-white/45 underline" onClick={() => setBioOpen(true)}>full bio</button>)}
          {links.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">{links}</div>}
          {!place && !p.bio && links.length === 0 && <p className="text-white/40">Nothing filled in yet</p>}
        </div>
      ))}

      {pictures.length > 0 && box(`Photos (${pictures.length})`, (
        <div className="flex flex-wrap gap-2">
          {pictures.slice(0, 12).map((src) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer nofollow">
              {/* eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed */}
              <img src={src} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded-lg object-cover" />
            </a>
          ))}
        </div>
      ))}

      {media.length > 0 && box('Music and highlights', (
        <div className="space-y-0.5 text-[12px] text-white/55">
          {media.map(([label, items]) => (
            <p key={label}><span className="text-white/40">{label} ({items.length}): </span>{items.slice(0, 4).map(titleOf).filter(Boolean).join(' · ')}</p>
          ))}
        </div>
      ))}

      {box('History', (
        <div className="space-y-1 text-white/55">
          <div><span className="text-white">Started</span> · {new Date(d.createdAt).toLocaleString()}</div>
          <div><span className="text-white">Edited</span> · {new Date(p.updatedAt).toLocaleString()}</div>
          {d.claimedAt && <div><span className="text-white">Joined</span> · {new Date(d.claimedAt).toLocaleString()}</div>}
        </div>
      ))}
    </div>
  );
}

/** The review queue as a list of rows that open in place (/beta-admin). */
export function ArtistDraftsView({ endpoint, drafts, onChange, loadError }: {
  endpoint: string;
  drafts: ArtistDraft[] | null;
  onChange: (next: ArtistDraft[]) => void;
  /** Set when the queue itself failed to load, so the view does not sit on "Loading…". */
  loadError?: string | null;
}) {
  const [shown, setShown] = useState<string | null>(null);
  // Outlives the row: an approved draft leaves the list.
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div>
      {loadError && <p className="mb-3 text-sm text-red-400">Could not load the queue: {loadError}</p>}
      {notice && <p className="mb-3 text-sm text-amber-300">{notice}</p>}
      {!drafts && !loadError && <p className="text-white/40">Loading…</p>}
      {drafts && drafts.length === 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-white/40">
          No artist profiles waiting for review.
        </div>
      )}
      {drafts?.map((d) => {
        const open = shown === d.profile.id;
        return (
          <div key={d.profile.id} className="mb-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm">
            <button type="button" aria-expanded={open} onClick={() => { setShown(open ? null : d.profile.id); setNotice(null); }} className="flex w-full items-center gap-3 text-left">
              <DraftAvatar draft={d} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-white">{d.profile.name}</div>
                <div className="truncate text-[12px] text-white/45">by {d.createdBy?.name || 'an agent who no longer exists'}{d.createdBy?.agencyName ? ` · ${d.createdBy.agencyName}` : ''}</div>
              </div>
              <span aria-hidden className="w-4 shrink-0 text-center text-white/40">{open ? '−' : '+'}</span>
            </button>
            {open && <div className="mt-3 border-t border-white/[0.08] pt-3"><DraftDetail draft={d} stage="review" endpoint={endpoint} onChange={onChange} onNotice={setNotice} /></div>}
          </div>
        );
      })}
    </div>
  );
}

/** The profile photo when the agent added one, else the initials, as on an application row. */
export function DraftAvatar({ draft, big = false }: { draft: ArtistDraft; big?: boolean }) {
  const size = big ? 'h-12 w-12 text-lg' : 'h-8 w-8 text-xs';
  return isWebUrl(draft.profile.avatar)
    // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
    ? <img src={draft.profile.avatar} alt="" referrerPolicy="no-referrer" className={`${size} flex-none rounded-full object-cover`} />
    : <div className={`${size} grid flex-none place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/60`} style={HEAD}>{initials(draft.profile.name)}</div>;
}
