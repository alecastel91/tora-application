// "@foo", "foo" or a pasted instagram.com link (with paths or ?hl=) → the profile URL.
export function instagramUrl(handle: string): string {
    const clean = handle
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/^(www\.)?instagram\.com\//i, "")
        .replace(/^@+/, "")
        .split(/[/?#]/)[0];
    return `https://instagram.com/${clean}`;
}
