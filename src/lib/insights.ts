/**
 * Values of the /admin Insights contract (TORA_PROJECT/INSIGHTS_PLAN_2026-12-10.md)
 * shared by the tab and its proxy, so a filter the page offers is one the proxy accepts.
 */
export const INSIGHT_ROLES = ['ARTIST', 'AGENT', 'PROMOTER', 'VENUE'] as const;
export const INSIGHT_PLANS = ['FREE', 'TRIAL', 'MONTHLY', 'YEARLY'] as const;

/** The funnel steps in order, with their labels; a member's stage is one of them. */
export const STEP_LABEL: Record<string, string> = {
  signed_up: 'Signed up',
  profile_complete: 'Profile complete',
  verified: 'Verified',
  first_like: 'First like',
  first_connection: 'First connection',
  first_offer: 'First offer',
  first_booking: 'First booking',
  paying: 'Paying',
};
