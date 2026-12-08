/**
 * The one role palette on this site: the colours the app renders (its
 * --color-role-* tokens in tora-app/src/styles/index.css, checked against
 * the live stylesheet 2026-12-08). Every page, card and email reads it from
 * here; change the app first, then here.
 */
export const ROLE_COLORS: Record<string, string> = {
  ARTIST: '#667EEA',
  AGENT: '#43E97B',
  PROMOTER: '#FFC107',
  VENUE: '#F5576C',
};

export const roleColor = (role?: string | null) => ROLE_COLORS[(role || '').toUpperCase()] || '#999999';
