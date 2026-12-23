'use client';

import { useEffect, useState } from 'react';
import { roleName } from '@/lib/roleName';
import { getJson } from './getJson';
import { ProfileBoxes, type ProfileContent } from './ProfileBoxes';
import { PublicPageStatus, type PublicPageState } from './publicPage';
import { DAY_MONTH_YEAR, timeAgo } from './timeAgo';
import { Avatar, box, roleDot, words, Rows } from './ui';

type MemberProfile = {
  profile: ProfileContent & { role: string };
  verifyStatus: string | null;
  joinedAt: string;
  publicPage: PublicPageState;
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
    getJson<{ profiles?: MemberProfile[] }>(`/api/admin/waitlist/${applicationId}/profiles?env=${env}`)
      .then((data) => { if (!cancelled) setProfiles(data.profiles || []); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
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
          {box('On TORA', (
            <>
              <div className="mb-3 flex items-center gap-2.5">
                <Avatar name={p.name} src={p.avatar} />
                <div className="min-w-0">
                  <div className="break-words font-semibold text-white">{p.name}</div>
                  <div className="flex items-center gap-1.5 text-xs text-white/45">{roleDot(p.role)}{roleName(p.role)}</div>
                </div>
              </div>
              <Rows rows={[
                ['Verification', words(verifyStatus || 'UNVERIFIED')],
                ['Joined', DAY_MONTH_YEAR.format(new Date(joinedAt))],
                ['Last edit', timeAgo(p.updatedAt)],
                ['Public page', <PublicPageStatus key="page" page={page} />],
              ]} />
            </>
          ))}
          <ProfileBoxes profile={p} />
        </section>
      ))}
    </div>
  );
}
