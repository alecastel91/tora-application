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
const onHost = (domains: string) => new RegExp(`^([a-z0-9-]+\\.)*(${domains})(/|$)`, 'i');
const HOSTS: Partial<Record<LinkKey, RegExp>> = {
  instagram: onHost('instagram\\.com|instagr\\.am'),
  soundcloud: onHost('soundcloud\\.com'),
  spotify: onHost('spotify\\.com'),
  residentAdvisor: onHost('ra\\.co|residentadvisor\\.net'),
  bandcamp: onHost('bandcamp\\.com'),
  linkedin: onHost('linkedin\\.com'),
};

// "example.com", "café.com/page?x=1": an address typed without https://.
function siteUrl(v: string): string | null {
  if (/^@|\s/.test(v)) return null;
  try {
    const u = new URL(`https://${v}`);
    return /\.[a-z][a-z0-9-]+$/.test(u.hostname) && !u.username ? u.href : null;
  } catch {
    return null;
  }
}

// A bare handle → its page. No Spotify or Bandcamp: a name there says nothing about the address.
const FROM_HANDLE: Partial<Record<LinkKey, (handle: string, role: string) => string | null>> = {
  instagram: (h) => (/^[\w.]+$/.test(h.split(/[/?#]/)[0]) ? instagramUrl(h) : null),
  soundcloud: (h) => (/^[\w-]+$/.test(h) ? `https://soundcloud.com/${h}` : null),
  linkedin: (h) => (/^[\w-]+$/.test(h) ? `https://www.linkedin.com/in/${h}` : null),
  // RA is often given as the artist name, spaces included. /dj/… is an artist's
  // page: a venue's or promoter's name there would open somebody else.
  residentAdvisor: (h, role) => {
    if (roleName(role) !== 'Artist') return null;
    const url = raProfileUrl(h.replace(/^\/?dj\//i, ''));
    return /^https:\/\/ra\.co\/dj\/[a-z0-9._-]+$/.test(url) ? url : null;
  },
};

/**
 * The page a profile field points at: a full link, a link without https:// or
 * a handle ("@name"). Null when it cannot become one, to be shown as text.
 * Members and agents type these: only http(s) ever comes out (isWebUrl).
 */
export function profileLink(key: LinkKey, value: string, role: string): string | null {
  const url = toUrl(key, value.trim(), role);
  return isWebUrl(url) ? url : null;
}

function toUrl(key: LinkKey, v: string, role: string): string | null {
  if (/^https?:\/\//i.test(v)) return v;
  const bare = v.replace(/^@+/, '');
  if (HOSTS[key]?.test(bare)) return `https://${bare}`;
  // A platform's field may hold a name with a dot ("dj.name"): another site there needs a path too.
  const anySite = key === 'website' || key === 'mixtape' || /\.[^/]+\/[^/?#]/.test(v);
  return (anySite && siteUrl(v)) || FROM_HANDLE[key]?.(bare, role) || null;
}
