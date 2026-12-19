// "@foo", "foo" or a pasted instagram.com / m.instagram.com / instagr.am link (with paths or ?hl=) → the profile URL.
export function instagramUrl(handle: string): string {
    const clean = handle
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/^(?:[a-z0-9-]+\.)?(?:instagram\.com|instagr\.am)\//i, "")
        .replace(/^@+/, "")
        .split(/[/?#]/)[0];
    return `https://instagram.com/${clean}`;
}
