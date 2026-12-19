// Waitlist rows carry the role as the website writes it ("Promoter") or as
// the app does ("PROMOTER"). Every check and label reads it in one form.
export const roleName = (role: string | null | undefined): string =>
    role ? role.charAt(0).toUpperCase() + role.slice(1).toLowerCase() : '';
