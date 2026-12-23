'use client';

import { useEffect, useState } from 'react';
import { roleName } from '@/lib/roleName';
import { ProfileBoxes, type ProfileContent } from './ProfileBoxes';
import { publicPageHref, PAGE_PROBLEM } from './publicPage';
import { DAY_MONTH_YEAR, timeAgo } from './timeAgo';
import { Avatar, box, roleDot } from './ui';

type MemberProfile = {
  profile: ProfileContent & { role: string };
  verifyStatus: string | null;
  joinedAt: string;
  /** Null when the page is switched off; `problem` says why a switched-on page is not live. */
  publicPage: { slug: string; problem: string | null } | null;
};

/**
 * What a signed-up applicant has added so far, one block per role profile.
 * Loaded when the row opens: mount it with a key per application.
 */
export function MemberProfiles({ applicationId, env }: { applicationId: string; env: string }) {
  const [profiles, setProfiles] = useState<MemberProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/waitlist/${applicationId}/profiles?env=${env}`, { credentials: 'include', cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (!cancelled) setProfiles(data.profiles || []);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; };
  }, [applicationId, env, attempt]);

  if (error) return box('Profile', (
    <p className="text-sm text-red-400">
      Could not load the profile: {error}{' '}
      <button onClick={() => { setError(null); setAttempt((n) => n + 1); }} className="text-white/60 underline hover:text-white">Try again</button>
    </p>
  ));
  if (!profiles) return box('Profile', <p className="text-sm text-white/40">Loading…</p>);
  if (!profiles.length) return box('Profile', <p className="text-sm text-white/40">No profile found for this application</p>);

  return (
    <div className="text-sm">
      {profiles.map(({ profile: p, verifyStatus, joinedAt, publicPage: page }) => (
        <section key={p.id}>
          {box(`On TORA as ${roleName(p.role)}`, (
            <>
              <div className="mb-3 flex items-center gap-2.5">
                <Avatar name={p.name} src={p.avatar} />
                <div className="min-w-0">
                  <div className="break-words font-semibold text-white">{p.name}</div>
                  <div className="flex items-center gap-1.5 text-xs text-white/45">{roleDot(p.role)}{roleName(p.role)}</div>
                </div>
              </div>
              <dl className="grid grid-cols-[104px_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-white/40">Verification</dt><dd className="text-white">{(verifyStatus || 'UNVERIFIED').toLowerCase().replace(/_/g, ' ')}</dd>
                <dt className="text-white/40">Joined</dt><dd className="text-white">{DAY_MONTH_YEAR.format(new Date(joinedAt))}</dd>
                <dt className="text-white/40">Last edit</dt><dd className="text-white">{timeAgo(p.updatedAt)}</dd>
                <dt className="text-white/40">Public page</dt>
                <dd className="break-words text-white">
                  {!page ? 'Switched off'
                    : page.problem ? <span className="text-amber-300/90">Not live: {PAGE_PROBLEM[page.problem] || page.problem}</span>
                    : <a href={publicPageHref(page.slug)} target="_blank" rel="noopener noreferrer" className="text-infrared hover:underline">Open public page ↗</a>}
                </dd>
              </dl>
            </>
          ))}
          <ProfileBoxes profile={p} />
        </section>
      ))}
    </div>
  );
}
