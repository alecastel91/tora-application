// Built once: a formatter per call is slow over a few thousand rows.
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
export const DAY_MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// "just now", "2h ago", "yesterday", "3 days ago", then "19 Dec": enough to scan an admin list by.
export function timeAgo(iso: string | null | undefined): string {
    if (!iso) return '—';
    const then = new Date(iso);
    const now = new Date();
    const ms = now.getTime() - then.getTime();
    if (Number.isNaN(ms)) return '—';
    const hours = Math.floor(ms / 3600000);
    if (hours >= 0 && hours < 24) return hours < 1 ? 'just now' : `${hours}h ago`;
    // Calendar days, so 23:00 two days back is not "yesterday".
    const days = Math.round((midnight(now) - midnight(then)) / 86400000);
    if (days >= 1 && days < 14) return days === 1 ? 'yesterday' : `${days} days ago`;
    // Older, or in the future: the date itself.
    return (then.getFullYear() === now.getFullYear() ? DAY_MONTH : DAY_MONTH_YEAR).format(then);
}
