/** A member's public page (torahub.io/@slug). */
export const publicPageHref = (slug: string) => `/@${encodeURIComponent(slug)}`;

/** Why a page that is switched on is not live (the backend's publishProblem). */
export const PAGE_PROBLEM: Record<string, string> = {
  VERIFICATION_REQUIRED: 'Not verified yet',
  ROLE_NOT_PUBLIC: 'Role has no public page',
  PROFILE_UNAVAILABLE: 'Profile unavailable',
};
