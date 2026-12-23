'use client';

import { useState } from 'react';
import { PROVIDER_LABEL, STORE_LABEL } from '@/lib/publicProfile';
import { PROMOTER_KIND_LABELS } from '@/lib/promoterKind';
import { LINK_LABELS, profileLink, type LinkKey } from './profileLinks';
import { box, isWebUrl } from './ui';

/** A profile as its owner (or, for a draft, the agent) has filled it in. */
export type ProfileContent = {
  id: string; name: string; avatar: string | null; bio: string | null; bioLong: string | null;
  city: string | null; country: string | null; zone: string | null; genres: string[]; label: string | null; playStyles: string[];
  instagram: string | null; soundcloud: string | null; spotify: string | null; residentAdvisor: string | null;
  website: string | null; bandcamp: string | null; mixtape: string | null;
  photos: unknown; pressPhotos: unknown; sets: unknown; releases: unknown; videos: unknown; pastHighlights: unknown;
  updatedAt: string;
  // Members only (GET /waitlist/:id/profiles): a draft is always an artist.
  role?: string; linkedin?: string | null; promoterKind?: string | null; agencyName?: string | null; rosterCount?: number;
  venueCapacity?: number | null; venueRooms?: number | null; venueRoomsSpec?: unknown; nights?: unknown;
};

// Everything below was typed by a member or an agent, not by us: links go
// through isWebUrl, and the media fields are JSON whose shape this page does
// not get to assume.
type Item = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const items = (v: unknown): Item[] => list(v).map((i) => (i && typeof i === 'object' ? i as Item : { url: i }));
const urlOf = (v: unknown) => (typeof v === 'string' ? v : (v as { url?: unknown } | null)?.url);
const join = (parts: unknown[], by = ' · ') => parts.filter((p) => (typeof p === 'string' && p.trim()) || typeof p === 'number').join(by);
const words = (v: string) => v.toLowerCase().replace(/_/g, ' ');

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href.trim()} target="_blank" rel="noopener noreferrer nofollow" className="text-white/80 underline decoration-white/25 hover:text-white">{children}</a>
);

const linked = (text: string, url: unknown) => (isWebUrl(url) ? <A href={url}>{text}</A> : text);
const recording = (i: Item) => linked(join([i.title]) || PROVIDER_LABEL[String(i.provider)] || join([i.url]), i.url);
const release = (i: Item) => {
  const stores = items(i.links).filter((l) => isWebUrl(l.url));
  return (
    <>
      {join([i.title, i.type, i.year, i.label])}
      {stores.map((l, n) => <span key={n}> · <A href={l.url as string}>{STORE_LABEL[String(l.store)] || 'Link'}</A></span>)}
    </>
  );
};
const highlight = (i: Item) => linked(join([i.venue || i.title, i.artist, i.city, i.year]), i.raUrl);
const night = (i: Item) => join([i.name, i.venue, i.city, typeof i.frequency === 'string' && words(i.frequency)]);

const room = (r: Item) => (
  <>
    <span className="text-white/80">{join([r.name, r.capacity && `capacity ${r.capacity}`]) || 'Room'}</span>
    {list(r.equipment).length > 0 && (
      <span className="block">
        {items(r.equipment).map((e) => join([
          Number(e.quantity) > 1 && `${e.quantity}×`,
          join([e.brand, e.model], ' ') || (typeof e.category === 'string' && words(e.category)),
          e.note && `(${e.note})`,
        ], ' ')).filter(Boolean).join(', ')}
      </span>
    )}
  </>
);

/** The profile itself: Profile, Photos, Music and highlights. The same boxes for an agent's draft and a member. */
export function ProfileBoxes({ profile: p }: { profile: ProfileContent }) {
  const [bioOpen, setBioOpen] = useState(false);

  const place = join([p.city, p.zone, p.country]);
  const facts = join([p.genres.join(', '), words(p.playStyles.join(', ')), p.label && `label ${p.label}`]);
  const roleRows = ([
    ['Kind', p.promoterKind && (PROMOTER_KIND_LABELS[p.promoterKind] || p.promoterKind)],
    ['Agency', p.agencyName],
    ['Roster', p.rosterCount],
    ['Capacity', p.venueCapacity],
    ['Rooms', p.venueRooms],
  ] as const).filter(([, v]) => v || v === 0);
  const links = (Object.keys(LINK_LABELS) as LinkKey[]).flatMap((key) => {
    const value = p[key]?.trim();
    if (!value) return [];
    const href = profileLink(key, value, p.role);
    return [href
      ? <A key={key} href={href}>{LINK_LABELS[key]}</A>
      : <span key={key} className="break-all text-white/60">{LINK_LABELS[key]}: {value}</span>];
  });
  // Once each: the same picture is often both a photo and a press photo.
  const pictures = [...new Set([...list(p.photos), ...list(p.pressPhotos)].map(urlOf).filter(isWebUrl))];
  const media = ([
    ['Sets', p.sets, recording], ['Releases', p.releases, release], ['Videos', p.videos, recording],
    ['Highlights', p.pastHighlights, highlight], ['Nights', p.nights, night], ['Rooms and equipment', p.venueRoomsSpec, room],
  ] as const).map(([label, v, show]) => [label, items(v), show] as const).filter(([, rows]) => rows.length);
  const filled = place || facts || roleRows.length || p.bio || p.bioLong || links.length;

  return (
    <>
      {(filled || (!pictures.length && !media.length)) && box('Profile', (
        <div className="space-y-2">
          {place && <p className="text-white/70">{place}</p>}
          {facts && <p className="text-[13px] text-white/60">{facts}</p>}
          {roleRows.length > 0 && (
            <dl className="grid grid-cols-[104px_1fr] gap-x-3 gap-y-1.5">
              {roleRows.map(([k, v]) => <div key={k} className="contents"><dt className="text-white/40">{k}</dt><dd className="break-words text-white">{v}</dd></div>)}
            </dl>
          )}
          {p.bio && <p className="whitespace-pre-wrap break-words text-white/85">{p.bio}</p>}
          {p.bioLong && (bioOpen
            ? <p className="whitespace-pre-wrap break-words text-white/70">{p.bioLong}</p>
            : <button className="text-[12px] text-white/45 underline" onClick={() => setBioOpen(true)}>full bio</button>)}
          {links.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">{links}</div>}
          {!filled && <p className="text-white/40">Nothing filled in yet</p>}
        </div>
      ))}

      {pictures.length > 0 && box(`Photos (${pictures.length})`, (
        <div className="flex flex-wrap gap-2">
          {pictures.map((src) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer nofollow">
              {/* eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed */}
              <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-20 rounded-lg object-cover" />
            </a>
          ))}
        </div>
      ))}

      {media.map(([label, rows, show]) => (
        <div key={label}>
          {box(`${label} (${rows.length})`, (
            <ul className="space-y-1.5 break-words text-[13px] text-white/60">
              {rows.map((i, n) => <li key={n}>{show(i)}</li>)}
            </ul>
          ))}
        </div>
      ))}
    </>
  );
}
