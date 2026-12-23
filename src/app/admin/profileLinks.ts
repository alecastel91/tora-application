import { raProfileUrl } from '@/lib/publicProfile';
import { roleName } from '@/lib/roleName';
import { instagramUrl } from './instagramUrl';
import { isWebUrl } from './ui';

export type LinkKey = 'instagram' | 'soundcloud' | 'spotify' | 'residentAdvisor' | 'bandcamp' | 'website' | 'mixtape' | 'linkedin';

export const LINK_LABELS: Record<LinkKey, string> = {
  instagram: 'Instagram', soundcloud: 'SoundCloud', spotify: 'Spotify', residentAdvisor: 'Resident Advisor',
  bandcamp: 'Bandcamp', website: 'Website', mixtape: 'Mix', linkedin: 'LinkedIn',
};

// Each platform's own addresses, as pasted without https:// (any subdomain).
const HOSTS: Partial<Record<LinkKey, RegExp>> = {
  instagram: /^([a-z0-9-]+\.)*(instagram\.com|instagr\.am)(\/|$)/i,
  soundcloud: /^([a-z0-9-]+\.)*soundcloud\.com(\/|$)/i,
  spotify: /^([a-z0-9-]+\.)*spotify\.com(\/|$)/i,
  residentAdvisor: /^([a-z0-9-]+\.)*(ra\.co|residentadvisor\.net)(\/|$)/i,
  bandcamp: /^([a-z0-9-]+\.)*bandcamp\.com(\/|$)/i,
  linkedin: /^([a-z0-9-]+\.)*linkedin\.com(\/|$)/i,
};
// "example.com", "café.com/page?x=1": an address typed without https://.
function siteUrl(v: string): string | null {
  if (/\s/.test(v)) return null;
  try {
    const u = new URL(`https://${v}`);
    return /\.[a-z][a-z0-9-]+$/.test(u.hostname) && !u.username ? u.href : null;
  } catch {
    return null;
  }
}

// A bare handle → its page. No Spotify or Bandcamp: a name there says nothing about the address.
const FROM_HANDLE: Partial<Record<LinkKey, (handle: string) => string | null>> = {
  instagram: (h) => (/^[\w.]+$/.test(h.split(/[/?#]/)[0]) ? instagramUrl(h) : null),
  soundcloud: (h) => (/^[\w-]+$/.test(h) ? `https://soundcloud.com/${h}` : null),
  linkedin: (h) => (/^[\w-]+$/.test(h) ? `https://www.linkedin.com/in/${h}` : null),
  // RA is often given as the artist name, spaces included.
  residentAdvisor: (h) => { const url = raProfileUrl(h.replace(/^\/?dj\//i, '')); return /^https:\/\/ra\.co\/dj\/[a-z0-9._-]+$/.test(url) ? url : null; },
};

/**
 * The page a profile field points at: a full link, a link without https:// or
 * a handle ("@name"). Null when it cannot become one, to be shown as text.
 * A Resident Advisor name is an artist's page (/dj/…), so only an artist's name
 * becomes a link: a venue's would open somebody else.
 * Members and agents type these: only http(s) ever comes out (isWebUrl).
 */
export function profileLink(key: LinkKey, value: string, role = 'Artist'): string | null {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return isWebUrl(v) ? v : null;
  const bare = v.replace(/^@+/, '');
  const handle = key === 'residentAdvisor' && roleName(role) !== 'Artist' ? () => null : FROM_HANDLE[key];
  // Where a handle is expected a dot is not enough ("dj.name"): a site there has a path too.
  const site = HOSTS[key]?.test(bare) ? `https://${bare}` : !handle || /\.[^/]+\/[^/?#]/.test(v) ? siteUrl(v) : null;
  const url = site ?? handle?.(bare);
  return isWebUrl(url) ? url : null;
}
