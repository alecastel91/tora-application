// "just now", "2h ago", "Yesterday", "3 days", then the date: enough to scan an admin list by.
export function timeAgo(iso: string | null | undefined): string {
    if (!iso) return '—';
    const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3600000);
    if (hours < 1) return 'just now';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 14) return days === 1 ? 'Yesterday' : `${days} days`;
    return new Date(iso).toLocaleDateString();
}
