/** A member's public page (torahub.io/@slug). */
export const publicPageHref = (slug: string) => `/@${encodeURIComponent(slug)}`;

/** Why a page that is switched on is not live (the backend's publishProblem). */
const PAGE_PROBLEM: Record<string, string> = {
  VERIFICATION_REQUIRED: 'Not verified yet',
  ROLE_NOT_PUBLIC: 'Role has no public page',
  PROFILE_UNAVAILABLE: 'Profile unavailable',
};
export const pageProblem = (code: string) => PAGE_PROBLEM[code] || code;

/** A profile's page as the backend describes it: null when switched off, `problem` when switched on but not live. */
export type PublicPageState = { slug: string; problem: string | null } | null;

/** The link to a live page, or why there is none. */
export function PublicPageStatus({ page }: { page: PublicPageState }) {
  if (!page) return <>Switched off</>;
  if (page.problem) return <span className="text-amber-300/90">Not live: {pageProblem(page.problem)}</span>;
  return <a href={publicPageHref(page.slug)} target="_blank" rel="noopener noreferrer" className="text-infrared hover:underline">Open public page ↗</a>;
}
