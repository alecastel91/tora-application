import { roleName } from './roleName';

// The app's promoterKind values (tora-app AddProfileScreen / artistPage.promoter*).
export const PROMOTER_KINDS = ['PERSON', 'BRAND', 'RADIO'] as const;

/** The kinds as the admin shows them. */
export const PROMOTER_KIND_LABELS: Record<string, string> = { PERSON: 'Person', BRAND: 'Party brand', RADIO: 'Radio station' };

// One rule for the form, /admin, Invite all and the apply route: a radio
// station (picked under Promoter, or ticked on a Venue) joins as a Promoter
// of kind RADIO; only promoters carry a kind. Roles read in either spelling
// ("Promoter" from the website, "PROMOTER" from the app).
export const isRadio = (role: string | null | undefined, kind: string | null | undefined) =>
    kind === 'RADIO' && (roleName(role) === 'Promoter' || roleName(role) === 'Venue');

export const inviteRole = (role: string | null | undefined, kind: string | null | undefined) =>
    (isRadio(role, kind) ? 'Promoter' : roleName(role));

export const inviteKind = (role: string | null | undefined, kind: string | null | undefined) =>
    (inviteRole(role, kind) === 'Promoter' ? kind || undefined : undefined);

// A kind as the form offers it: any kind on a Promoter, RADIO on a Venue.
export const kindAllowed = (role: string | null | undefined, kind: unknown) =>
    (roleName(role) === 'Promoter' && (PROMOTER_KINDS as readonly unknown[]).includes(kind))
    || (roleName(role) === 'Venue' && kind === 'RADIO');
