// Shared by the admin views, so every list looks the same: list tags, detail
// chips, table cells, the two fonts and the initials avatar.
export const TAG = 'whitespace-nowrap rounded border px-1.5 py-px text-[11px]';
export const CHIP = 'rounded-md border border-white/15 px-2 py-0.5';
export const TH = 'border-b border-white/[0.08] px-2.5 pb-2 font-semibold';
export const TD = 'border-b border-white/[0.08] px-2.5 py-2.5';

export const HEAD = { fontFamily: 'var(--font-rajdhani), sans-serif' };
export const BODY = { fontFamily: 'var(--font-space-grotesk), sans-serif' };

export const initials = (name: string) => name.trim().split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

/** A titled section of a detail panel. */
export const box = (label: string, children: React.ReactNode) => (
    <div className="mb-3.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
        <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-white/35">{label}</div>
        {children}
    </div>
);
