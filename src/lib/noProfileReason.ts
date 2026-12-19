// Why POST /api/invitations/create made no profile (tora-backend `preCreateSkipped`).
// Older backends send no reason: then every possible cause is named.
export const noProfileReason = (skipped: unknown): string =>
    skipped === 'ROLE_TAKEN' ? 'the account already has this role'
    : skipped === 'ERROR' ? 'the backend could not create it, see its log'
    : 'role already on the account, or a backend error';
