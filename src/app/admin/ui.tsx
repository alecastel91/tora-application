import { useState } from 'react';
import { roleColor } from '@/lib/roleColors';

// Shared by the admin views, so every list looks the same: list tags, detail
// chips, table cells, the two fonts, the avatar and the role dot.
export const TAG = 'whitespace-nowrap rounded border px-1.5 py-px text-[11px]';
export const CHIP = 'rounded-md border border-white/15 px-2 py-0.5';
export const TH = 'border-b border-white/[0.08] px-2.5 pb-2 font-semibold';
export const TD = 'border-b border-white/[0.08] px-2.5 py-2.5';

export const HEAD = { fontFamily: 'var(--font-rajdhani), sans-serif' };
export const BODY = { fontFamily: 'var(--font-space-grotesk), sans-serif' };

const initials = (name: string) => name.trim().split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

/** Members type these links: only http(s) counts, never javascript: or data:. */
export const isWebUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim());

/** The profile photo when there is one and it loads, else the initials. */
export function Avatar({ name, src, big = false }: { name: string; src?: string | null; big?: boolean }) {
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const size = big ? 'h-12 w-12 text-lg' : 'h-8 w-8 text-xs';
    return isWebUrl(src) && src !== failedSrc
        // eslint-disable-next-line @next/next/no-img-element -- any host a profile points at; next/image needs each one listed
        ? <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} referrerPolicy="no-referrer" className={`${size} flex-none rounded-full object-cover`} />
        : <div className={`${size} grid flex-none place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/60`} style={HEAD}>{initials(name)}</div>;
}

export const roleDot = (role: string) => <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ backgroundColor: roleColor(role) }} />;

/** A titled section of a detail panel. */
export const box = (label: string, children: React.ReactNode) => (
    <div className="mb-3.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
        <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-white/35">{label}</div>
        {children}
    </div>
);

/** Label and value lines inside a box. */
export const Rows = ({ rows }: { rows: readonly (readonly [string, React.ReactNode])[] }) => (
    <dl className="grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {rows.map(([label, value]) => (
            <div key={label} className="contents"><dt className="text-white/40">{label}</dt><dd className="break-words text-white">{value}</dd></div>
        ))}
    </dl>
);

/** An API code as words: "PENDING_REVIEW" → "pending review". */
export const words = (code: string) => code.toLowerCase().replace(/_/g, ' ');
