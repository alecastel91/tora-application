"use client";

import { useState, useEffect, useRef } from "react";
import { RecapView } from "./RecapView";
import { InsightsView } from "./InsightsView";
import { ModerationView, fetchReports, type Report } from "./ModerationView";
import { OrganisationsView } from "./OrganisationsView";
import { ReferralRewardsView } from "./ReferralRewardsView";
import { ArtistDraftsView, fetchDrafts, type ArtistDraft } from "./ArtistDraftsView";
import { AdminPushToggle, isStandalone } from "./AdminPushToggle";
import { roleColor } from "@/lib/roleColors";
import {
    type RowAttribution, sourceKey, sourceLabel, campaignDetail, mediumLabel, referrerLabel,
    distinctSources, distinctCampaigns, matchesAttribution, DIRECT,
} from "./attribution";
import { motion } from "framer-motion";
import Image from "next/image";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InfraredInput } from "@/components/ui/InfraredInput";
import { InfraredButton } from "@/components/ui/InfraredButton";
import { TORALoader } from "@/components/ui/TORALoader";

// All waitlist reads/writes now go through /api/admin/waitlist[/:id]
// (Next.js proxy → backend service_role). Direct anon Supabase reads
// stopped working when we enabled RLS to close the PII leak.
const envMode = process.env.NEXT_PUBLIC_ENV_MODE || 'production';

// Backend refusal codes for POST /waitlist/:id/remind, as admin alerts.
// The app's promoterKind values, as the admin shows them.
const PROMOTER_KIND_LABELS: Record<string, string> = { PERSON: 'Person', BRAND: 'Party brand', RADIO: 'Radio station' };

const REMIND_ERRORS: Record<string, string> = {
    SIGNED_UP: 'They have already signed up.',
    REMINDERS_DONE: 'All 3 reminders have been sent.',
    NOT_REMINDABLE: 'This invitation can no longer be reminded.',
    DAILY_CAP: "Today's reminder limit is reached. Try again tomorrow.",
};

// "Invite all approved" runs in batches of this size per server call
// (mirrors BATCH_MAX in /api/admin/send-invitations-bulk).
const BULK_BATCH = 5;

type BulkResult = {
    id: string;
    name: string;
    email: string;
    status: 'invited' | 'invited_email_failed' | 'skipped' | 'failed';
    code?: string;
    error?: string;
};

// Helper function to convert artist name to RA URL slug
const convertToRASlug = (name: string): string => {
    return name
        .toLowerCase()
        .replace(/\s+\(([^)]+)\)/g, '-$1')     // "DNG (1)" → "dng-1" (space+brackets to dash+content)
        .replace(/\s+/g, '')                   // Remove remaining spaces: "Al Jones" → "aljones"
        .replace(/--+/g, '-')                  // Multiple dashes to single dash
        .replace(/^-|-$/g, '');                // Remove leading/trailing dashes
};

export interface Application {
    id: string;  // UUID is a string, not a number
    created_at: string;
    phone_number: string;
    role: string;
    first_name: string;
    last_name: string;
    profile_name: string;
    email: string;
    zone: string;
    country: string;
    city: string;
    genres: string;
    instagram: string;
    resident_advisor: string | null;
    soundcloud: string | null;
    agency_name: string | null;
    website: string | null;
    linkedin: string | null;
    venue_capacity: string | null;
    // Promoters: PERSON | BRAND | RADIO. A Venue row with RADIO is a radio that
    // applied under Venue: it joins as a Promoter of kind RADIO.
    promoter_kind?: string | null;
    existing_user_id: string | null;
    referral_code?: string | null;
    language?: string | null;
    application_type: string;
    status: string;
    coupon_code: string | null;
    invited_at: string | null;
    // Invitation reminders (backend cron, max 3; a new code resets them).
    reminder_count?: number;
    last_reminder_at?: string | null;
    // Campaign that brought this applicant. Null = Direct, which is normal.
    // Written by the website; sanitised again by a DB trigger. See
    // src/lib/attribution.ts and tora-backend/migrations/006_*.sql.
    attribution?: RowAttribution;
}

/**
 * Is this ADD_PROFILE row backed by an account that the application's OWN
 * email owns?
 *
 * `existing_user_id` is written by the public apply form with the anon key, so
 * anyone can submit a row that points at somebody else's account and asks for
 * a profile on it. The backend refuses that outright (ACCOUNT_MISMATCH on
 * invitation create), but until someone presses the button the dashboard would
 * still show it as an ordinary "Additional Profile" — a forged row dressed as
 * a routine one. The check here is the evidence the dashboard actually has:
 * the same address appears on another row that reached INVITED or SIGNED_UP,
 * which is how every genuine account in the waitlist came to exist.
 *
 * A false negative is survivable (the row is flagged, the admin looks closer);
 * presenting a forged row as genuine is not.
 */
// Applicants type emails with stray spaces and capitals; compare them the way login does.
const normEmail = (e?: string | null) => (e || "").trim().toLowerCase();

function addProfileAccountMatches(app: Application, all: Application[]): boolean {
    if (!app.existing_user_id) return false;
    const email = normEmail(app.email);
    if (!email) return false;
    return all.some(
        (other) =>
            other.id !== app.id &&
            normEmail(other.email) === email &&
            (other.status === "INVITED" || other.status === "SIGNED_UP")
    );
}

// Status filters, in button order; ?filter= deep links pick one of them.
const FILTERS = ['all', 'pending', 'approved', 'invited', 'signed_up', 'declined'];

// Until launch the backend saves STANDARD as FOUNDING (and the email says
// Founding). At launch, drop the note.
const STANDARD_NOTE = 'Founding before launch';

// The dashboard's views, in tab order, with their labels.
const VIEWS = { applications: 'Applications', recap: 'Recap', insights: 'Insights', moderation: 'Moderation', organisations: 'Agencies', referrals: 'Referrals' } as const;

export default function AdminDashboard() {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [applications, setApplications] = useState<Application[]>([]);
    const [loading, setLoading] = useState(false);
    const [flashId, setFlashId] = useState<string | null>(null);
    const [filter, setFilter] = useState("all");
    const [roleFilter, setRoleFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    // ACCEPTANCE CRITERIA (campaign filters)
    //   I1. Options are built from the values actually present in the loaded
    //       rows, never a hard-coded list, so a new campaign appears by itself.
    //   I2. "all" on either filter means that filter constrains nothing.
    //   I3. They compose with the existing status, role and search filters
    //       rather than replacing them.
    const [sourceFilter, setSourceFilter] = useState("all");
    const [campaignFilter, setCampaignFilter] = useState("all");
    const [invitationPackages, setInvitationPackages] = useState<Record<string, string>>({});
    // Pre-launch: invitations are PROFILE_ONLY unless ticked as a founder exception (friends).
    const [fullAccess, setFullAccess] = useState<Record<string, boolean>>({});
    const accessFor = (id: string) => (fullAccess[id] ? 'FULL' : 'PROFILE_ONLY');
    // Promoter kind: the applicant's choice on the form, or the admin's on the row (saved on the row).
    const isRadio = (a: Application) => (a.role === 'Promoter' || a.role === 'Venue') && a.promoter_kind === 'RADIO';
    const [savingKindId, setSavingKindId] = useState<string | null>(null);
    const inviteRole = (a: Application) => (isRadio(a) ? 'Promoter' : a.role);
    const inviteKind = (a: Application) => (inviteRole(a) === 'Promoter' ? a.promoter_kind || undefined : undefined);
    const [view, setView] = useState<keyof typeof VIEWS>('applications');
    // Insights stays mounted once opened, so its numbers and open lists survive a tab switch.
    const [insightsOpened, setInsightsOpened] = useState(false);
    const [verifyPendingCount, setVerifyPendingCount] = useState<number | null>(null);
    // One moderation queue (profiles, messages, posts) feeds the tab and its dot.
    const [reports, setReports] = useState<Report[] | null>(null);
    const [reportsError, setReportsError] = useState<string | null>(null);
    // Artist profiles agents built before the artist joined, waiting for TORA's approval.
    const [drafts, setDrafts] = useState<ArtistDraft[] | null>(null);
    const [draftsError, setDraftsError] = useState<string | null>(null);
    const openReports = (reports || []).filter((r) => r.status === 'OPEN').length;
    // "Invite all approved" run: null when idle; results accumulate batch by batch.
    const [bulk, setBulk] = useState<{
        running: boolean;
        total: number;
        results: BulkResult[];
    } | null>(null);

    // TORA Admin notifications open /admin?filter=pending (or signed_up).
    useEffect(() => {
        const f = new URLSearchParams(window.location.search).get('filter');
        if (f && FILTERS.includes(f)) setFilter(f);
    }, []);

    // Badge on the Verification nav button — how many profiles await review.
    useEffect(() => {
        if (!isAuthenticated) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("/api/admin/verification/queue", { credentials: "include" });
                if (cancelled || !res.ok) return;
                const data = await res.json();
                setVerifyPendingCount((data.pending || []).length);
            } catch { /* badge is best-effort */ }
        })();
        fetchReports("/api/admin/moderation")
            .then((rows) => { if (!cancelled) setReports(rows); })
            .catch((e) => { if (!cancelled) setReportsError(e instanceof Error ? e.message : String(e)); });
        fetchDrafts("/api/admin/artist-drafts")
            .then((rows) => { if (!cancelled) setDrafts(rows); })
            .catch((e) => { if (!cancelled) setDraftsError(e instanceof Error ? e.message : String(e)); });
        return () => { cancelled = true; };
    }, [isAuthenticated]);

    // Check if already authenticated (server-side cookie verification)
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("/api/admin/session", { credentials: "include" });
                if (cancelled) return;
                const data = await res.json();
                // A beta-scoped session (the cockpit-only password) cannot
                // use this dashboard: its APIs would all 403. Show the login
                // with a hint — the session itself is left alone, so a
                // cockpit open in another tab keeps working; signing in here
                // with the full password simply replaces the cookie.
                if (data?.authenticated && data?.scope === "beta") {
                    setError("This browser is signed in with the beta cockpit password. Enter the full admin password here, or use /beta-admin for the cockpit.");
                    return;
                }
                if (data?.authenticated) {
                    setIsAuthenticated(true);
                    loadApplications();
                }
            } catch {
                // Network error — leave logged out
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const res = await fetch("/api/admin/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                // The installed TORA Admin app keeps its session for 30 days.
                body: JSON.stringify({ password, remember: isStandalone() }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                // The cockpit password grants beta scope only — this
                // dashboard would 403 on every call. Send it where it works.
                if (data?.scope === "beta") { window.location.href = "/beta-admin"; return; }
                setIsAuthenticated(true);
                setPassword("");
                setError("");
                loadApplications();
            } else {
                setError(data?.error || "Invalid password");
            }
        } catch {
            setError("Login failed. Try again.");
        }
    };

    const handleLogout = async () => {
        try {
            await fetch("/api/admin/logout", { method: "POST", credentials: "include" });
        } catch {
            // Logging out client-side anyway
        }
        setIsAuthenticated(false);
        setApplications([]);
    };

    // quiet: refresh without the spinner, so the list stays mounted and the
    // founder keeps their scroll position after an action.
    // Only the latest load may write: two quick actions start two refreshes,
    // and an older response arriving last would show a stale status.
    const loadSeq = useRef(0);
    const loadApplications = async ({ quiet = false } = {}) => {
        const seq = ++loadSeq.current;
        if (!quiet) setLoading(true);
        try {
            const res = await fetch(`/api/admin/waitlist?env=${envMode}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
            if (seq === loadSeq.current) setApplications(data.rows || []);
        } catch (err) {
            console.error('Error loading applications:', err);
        } finally {
            if (!quiet) setLoading(false);
        }
    };

    // After a row action: swap in the updated row, briefly mark the next row
    // so the founder can carry on, and refresh quietly in the background.
    const afterRowAction = (id: string, row?: Application) => {
        const i = filteredApplications.findIndex(a => a.id === id);
        const next = i >= 0 ? filteredApplications[i + 1] : undefined;
        if (next) {
            setFlashId(next.id);
            setTimeout(() => setFlashId(f => (f === next.id ? null : f)), 2000);
        }
        if (row) setApplications(prev => prev.map(a => (a.id === id ? { ...a, ...row } : a)));
        loadApplications({ quiet: true });
    };

    const patchWaitlistRow = async (id: string, body: Record<string, unknown>) => {
        const res = await fetch(`/api/admin/waitlist/${id}?env=${envMode}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        return data.row;
    };

    const handlePromoterKind = async (application: Application, kind: string | null) => {
        setSavingKindId(application.id);
        try {
            const row = await patchWaitlistRow(application.id, { promoter_kind: kind });
            setApplications(prev => prev.map(a => (a.id === application.id ? { ...a, ...row } : a)));
        } catch (e) {
            alert(`Could not save the promoter type: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
            setSavingKindId(null);
        }
    };

    const handleApprove = async (application: Application) => {
        const displayName = application.profile_name || `${application.first_name} ${application.last_name}`;
        if (!confirm(`Approve ${displayName}?`)) return;

        try {
            console.log('Approving application:', application.id);
            afterRowAction(application.id, await patchWaitlistRow(application.id, { status: 'APPROVED' }));
        } catch (err) {
            console.error('Error approving:', err);
            alert(`Failed to approve application: ${err}`);
        }
    };

    const handleRemoveRow = async (application: Application) => {
        const displayName = application.profile_name || `${application.first_name} ${application.last_name}`;
        const ok = confirm(
            `Remove this waitlist row for ${displayName} (${application.email})?\n\n` +
            `This deletes ONLY this application row. The user account and any other rows for the same email are untouched.\n\n` +
            `For full data removal (GDPR), use the "Delete (GDPR)" button instead.`
        );
        if (!ok) return;
        try {
            const res = await fetch('/api/admin/delete-waitlist-row', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ id: application.id }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                alert(`Failed to remove row: ${data.error || 'unknown error'}`);
                return;
            }
            setApplications(prev => prev.filter(a => a.id !== application.id));
            loadApplications({ quiet: true });
        } catch (err) {
            console.error('Remove row error:', err);
            alert(`Failed to remove row: ${err}`);
        }
    };

    const handleDeleteGdpr = async (application: Application) => {
        const displayName = application.profile_name || `${application.first_name} ${application.last_name}`;
        try {
            const dryRes = await fetch('/api/admin/delete-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ email: application.email, dryRun: true }),
            });
            if (!dryRes.ok) {
                alert('Could not preview deletion. Check console.');
                return;
            }
            const { counts } = await dryRes.json();
            const total = Object.values(counts as Record<string, number>).reduce((a, b) => a + b, 0);
            if (total === 0) {
                alert(`No data found for ${application.email}. Nothing to delete.`);
                return;
            }
            const summary = Object.entries(counts as Record<string, number>)
                .filter(([, v]) => v > 0)
                .map(([k, v]) => `  ${k}: ${v}`)
                .join('\n');
            const ok = confirm(
                `GDPR DELETION — Irreversible.\n\n` +
                `About to permanently delete all data for ${displayName} (${application.email}):\n\n${summary}\n\n` +
                `After this completes, reply to the requester by email confirming deletion.\n\nProceed?`
            );
            if (!ok) return;

            const delRes = await fetch('/api/admin/delete-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ email: application.email }),
            });
            if (!delRes.ok) {
                const data = await delRes.json().catch(() => ({}));
                alert(`Deletion failed: ${data.error || 'unknown error'}`);
                return;
            }
            alert(`✓ All data for ${application.email} has been deleted.`);
            loadApplications({ quiet: true });
        } catch (err) {
            console.error('GDPR deletion error:', err);
            alert(`Deletion failed: ${err}`);
        }
    };

    // The manual send skips the backend's spacing rule, so a second click
    // would send the next step at once: one reminder in flight at a time.
    // The ref answers within the same tick; the state greys the buttons.
    const remindLock = useRef(false);
    const [remindingId, setRemindingId] = useState<string | null>(null);
    const handleRemind = async (application: Application) => {
        if (remindLock.current) return;
        const n = (application.reminder_count ?? 0) + 1;
        if (!confirm(`Send reminder ${n}/3 to ${application.email}?`)) return;
        remindLock.current = true;
        setRemindingId(application.id);
        try {
            const res = await fetch(`/api/admin/waitlist/${application.id}/remind`, { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(REMIND_ERRORS[data?.code] || data?.error || `HTTP ${res.status}`);
            setApplications(prev => prev.map(a => (a.id === application.id ? { ...a, ...data } : a)));
            loadApplications({ quiet: true });
        } catch (err) {
            alert(`Reminder not sent: ${err instanceof Error ? err.message : err}`);
        } finally {
            remindLock.current = false;
            setRemindingId(null);
        }
    };

    const handleDecline = async (application: Application) => {
        const displayName = application.profile_name || `${application.first_name} ${application.last_name}`;
        if (!confirm(`Decline ${displayName}?`)) return;

        try {
            console.log('Declining application:', application.id);
            const row = await patchWaitlistRow(application.id, { status: 'DECLINED' });

            // Send decline email (fire-and-forget — don't block on failure)
            fetch('/api/send-decline', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    firstName: application.first_name,
                    email: application.email,
                    language: application.language,
                }),
            })
                .then(res => {
                    if (res.ok) {
                        console.log('Decline email sent successfully');
                    } else {
                        console.log('Decline email failed (status updated anyway):', res.status);
                    }
                })
                .catch(err => console.log('Decline email error (status updated anyway):', err));

            afterRowAction(application.id, row);
        } catch (err) {
            console.error('Error declining:', err);
            alert(`Failed to decline application: ${err}`);
        }
    };

    const handleSendInvitation = async (application: Application) => {
        const displayName = application.profile_name || `${application.first_name} ${application.last_name}`;
        if (!confirm(`Send invitation to ${displayName}?`)) return;

        try {
            // An ADD_PROFILE row whose account can't be matched to its own
            // email is either a stale row or a forged one. The backend refuses
            // the mismatch anyway, so this is about not letting it go out by
            // reflex — see addProfileAccountMatches.
            if (application.application_type === 'ADD_PROFILE'
                && !addProfileAccountMatches(application, applications)) {
                const proceed = confirm(
                    `⚠️ This "Additional Profile" row points at an existing account, but no account for ${application.email} ` +
                    `was found in the waitlist.\n\nAnyone can write that field on the apply form. ` +
                    `The backend will refuse it if the account's email doesn't match.\n\nSend anyway?`
                );
                if (!proceed) return;
            }

            // Check if this email already has an account in the backend.
            // The full waitlist is already loaded; filter client-side so we
            // don't hit the server for what we already have.
            let hasAccount = !!application.existing_user_id;
            if (!application.existing_user_id) {
                const existing = applications.find(
                    (a) => normEmail(a.email) === normEmail(application.email)
                        && a.id !== application.id
                        && (a.status === 'INVITED' || a.status === 'SIGNED_UP')
                );
                if (existing) {
                    const proceed = confirm(
                        `⚠️ ${application.email} already has an account (${existing.status}, ${existing.role}).\n\n` +
                        `This will add a new ${application.role} profile to their existing account.\n\n` +
                        `Continue?`
                    );
                    if (!proceed) return;
                    hasAccount = true;
                }
            }
            // Profile-only is for brand-new accounts; an existing account keeps its access level.
            const accessLevel = hasAccount || application.application_type === 'ADD_PROFILE' ? undefined : accessFor(application.id);
            const requestedPackage = invitationPackages[application.id] || 'STANDARD';

            // Generate unique coupon code (format: TORA-XXXX-XXXX)
            const couponCode = `TORA-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

            // Step 1: Create the invitation in the backend FIRST (via server-side proxy route).
            // If this fails, we do NOT update Supabase or send the email — so the user
            // never receives a code that doesn't exist in the backend database.
            const backendRes = await fetch('/api/admin/send-invitation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    code: couponCode,
                    email: application.email,
                    couponPackage: requestedPackage,
                    accessLevel,
                    referralCode: application.referral_code || undefined,
                    language: application.language || undefined,
                    existingUserId: application.existing_user_id,
                    applicationType: application.application_type,
                    firstName: application.first_name,
                    lastName: application.last_name,
                    profileName: application.profile_name,
                    role: inviteRole(application),
                    promoterKind: inviteKind(application),
                    phone: application.phone_number,
                    zone: application.zone,
                    country: application.country,
                    city: application.city,
                    genres: application.genres,
                    instagram: application.instagram,
                    residentAdvisor: application.resident_advisor,
                    soundcloud: application.soundcloud,
                    website: application.website,
                    linkedin: application.linkedin,
                    agencyName: application.agency_name,
                    venueCapacity: isRadio(application) ? undefined : application.venue_capacity
                })
            });

            if (!backendRes.ok) {
                const errBody = await backendRes.json().catch(() => ({}));
                throw new Error(
                    `Backend rejected invitation: ${errBody.error || backendRes.statusText}`
                );
            }
            // The access the member really got (FULL after the launch switch): the email follows it.
            // The access and package the member really got: before launch the backend
            // turns STANDARD into FOUNDING, and the email must follow what it saved.
            const created = (await backendRes.json().catch(() => ({})))?.invitation;
            const grantedAccess: string | undefined = created?.accessLevel || accessLevel;
            const grantedPackage: string = created?.couponPackage || requestedPackage;

            console.log('Invitation created in backend successfully');

            // Step 2: Backend invitation succeeded — mark the waitlist row
            // as INVITED. If this fails, we alert the admin; the backend
            // already has the invitation and they can manually reconcile.
            const row = await patchWaitlistRow(application.id, {
                status: 'INVITED',
                coupon_code: couponCode,
                invited_at: new Date().toISOString(),
            });

            // Send email based on application type
            if (application.application_type === 'ADD_PROFILE') {
                // Add Profile: send "profile approved" email (no code needed)
                fetch('/api/send-add-profile-approved', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        firstName: application.first_name || application.profile_name,
                        email: application.email,
                        role: inviteRole(application),
                        profileName: application.profile_name,
                        language: application.language,
                    }),
                })
                    .then(res => {
                        if (res.ok) {
                            console.log('Add-profile-approved email sent!');
                        } else {
                            console.log('Email failed:', res.status);
                        }
                    })
                    .catch(err => console.log('Email error:', err));
            } else {
                // New user: send invitation email with code. AWAIT it and
                // surface the result (F8-01) — the invitation + code are already
                // saved in the backend, so a silent email failure would leave a
                // founding member with a code that never arrives and the admin
                // believing it sent. On failure, show the code to relay by hand.
                let emailOk = false;
                let emailDetail = '';
                try {
                    const emailRes = await fetch('/api/send-invitation', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            firstName: application.profile_name || application.first_name,
                            email: application.email,
                            role: inviteRole(application),
                            couponCode: couponCode,
                            couponPackage: grantedPackage,
                            accessLevel: grantedAccess,
                            language: application.language,
                        }),
                    });
                    emailOk = emailRes.ok;
                    if (!emailOk) {
                        const b = await emailRes.json().catch(() => ({}));
                        emailDetail = b?.error || `HTTP ${emailRes.status}`;
                    }
                } catch (e) {
                    emailDetail = e instanceof Error ? e.message : String(e);
                }

                if (!emailOk) {
                    alert(
                        `⚠️ ${displayName} is invited and the code is SAVED — but the EMAIL FAILED to send.\n\n` +
                        `Code: ${couponCode}\nReason: ${emailDetail}\n\n` +
                        `Relay the code to ${application.email} manually, or retry the send.`
                    );
                }
            }
            afterRowAction(application.id, row);
        } catch (err) {
            console.error('Error sending invitation:', err);
            const message = err instanceof Error ? err.message : String(err);
            alert(`❌ Failed to send invitation\n\n${message}\n\nThe waitlist row was NOT updated. Please retry.`);
        }
    };

    /**
     * Invite every APPROVED row in one go. Runs server-side in batches of
     * BULK_BATCH so each request stays short; the server re-checks each
     * row's status before sending, so re-running after an interruption is
     * safe (already-invited rows are skipped, not re-sent).
     */
    const handleInviteAll = async () => {
        const allApproved = applications.filter(a => a.status === 'APPROVED');
        // Unverified ADD_PROFILE rows never go out in a batch — they need a
        // human look first, so they stay behind for the per-row button.
        const approved = allApproved.filter(
            a => a.application_type !== 'ADD_PROFILE' || addProfileAccountMatches(a, applications)
        );
        const held = allApproved.length - approved.length;
        if (approved.length === 0) {
            if (held > 0) alert(`${held} approved row(s) are "Additional Profile — unverified account". Invite those one by one after checking them.`);
            return;
        }
        const packages = approved.reduce<Record<string, number>>((acc, a) => {
            const p = a.application_type === 'ADD_PROFILE' ? 'ADD PROFILE' : (invitationPackages[a.id] || 'STANDARD');
            acc[p] = (acc[p] || 0) + 1;
            return acc;
        }, {});
        const breakdown = Object.entries(packages).map(([p, n]) => `${n} × ${p}`).join(', ');
        if (!confirm(
            `Send invitations to ALL ${approved.length} approved applicants?\n\n` +
            (held > 0 ? `${held} unverified "Additional Profile" row(s) are held back — invite those one by one.\n` : '') +
            `Packages: ${breakdown}\n` +
            `Access: ${approved.filter(a => a.application_type !== 'ADD_PROFILE' && fullAccess[a.id]).length} full now (friends), the rest profile-only until launch\n` +
            `(set each row's package dropdown first if it should not be STANDARD: ${STANDARD_NOTE})\n\n` +
            `Emails go out at roughly one per second. You can leave this page open and watch progress.`
        )) return;

        setBulk({ running: true, total: approved.length, results: [] });
        const queue = approved.map(a => ({ id: a.id, couponPackage: invitationPackages[a.id] || 'STANDARD', accessLevel: a.application_type === 'ADD_PROFILE' ? undefined : accessFor(a.id) }));

        for (let i = 0; i < queue.length; i += BULK_BATCH) {
            const items = queue.slice(i, i + BULK_BATCH);
            let batchResults: BulkResult[];
            try {
                const res = await fetch('/api/admin/send-invitations-bulk', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ env: envMode, items }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
                batchResults = data.results;
            } catch (err) {
                // Whole batch failed to reach the server: mark its rows failed and keep going.
                const message = err instanceof Error ? err.message : String(err);
                batchResults = items.map(it => {
                    const a = approved.find(x => x.id === it.id)!;
                    return {
                        id: it.id,
                        name: a.profile_name || `${a.first_name} ${a.last_name}`,
                        email: a.email,
                        status: 'failed' as const,
                        error: message,
                    };
                });
            }
            setBulk(prev => prev ? { ...prev, results: [...prev.results, ...batchResults] } : prev);
        }

        setBulk(prev => prev ? { ...prev, running: false } : prev);
        await loadApplications({ quiet: true });
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'PENDING': return 'bg-yellow-500/20 text-yellow-300';
            case 'APPROVED': return 'bg-green-500/20 text-green-300';
            case 'INVITED': return 'bg-blue-500/20 text-blue-300';
            case 'SIGNED_UP': return 'bg-purple-500/20 text-purple-300';
            case 'DECLINED': return 'bg-red-500/20 text-red-300';
            default: return 'bg-gray-500/20 text-gray-300';
        }
    };

    const getRoleColor = roleColor;

    const filteredApplications = applications.filter(app => {
        // Filter by status
        if (filter !== 'all' && app.status?.toLowerCase() !== filter) return false;

        // Filter by role
        if (roleFilter !== 'all' && app.role?.toLowerCase() !== roleFilter) return false;

        // I3: campaign source / campaign, composed with the rest
        if (!matchesAttribution(app.attribution, sourceFilter, campaignFilter)) return false;

        // Search filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            return (
                app.profile_name?.toLowerCase().includes(query) ||
                app.first_name?.toLowerCase().includes(query) ||
                app.last_name?.toLowerCase().includes(query) ||
                app.email?.toLowerCase().includes(query) ||
                app.role?.toLowerCase().includes(query) ||
                app.city?.toLowerCase().includes(query)
            );
        }

        return true;
    });

    // Artists an agent added wait for review like a pending application, so
    // they sit in the same list under the same filters. They carry no campaign,
    // so a source or campaign filter hides them.
    const filteredDrafts = (drafts || []).filter((d) => {
        if (filter !== 'all' && filter !== 'pending') return false;
        if (roleFilter !== 'all' && roleFilter !== 'artist') return false;
        if (sourceFilter !== 'all' || campaignFilter !== 'all') return false;
        if (!searchQuery) return true;
        const query = searchQuery.toLowerCase();
        return [d.profile.name, d.contact?.firstName, d.contact?.lastName, d.contact?.email, d.profile.city, d.createdBy?.name, d.createdBy?.agencyName, 'artist']
            .some((v) => v?.toLowerCase().includes(query));
    });

    // I1: derived from the loaded rows, so new campaigns appear on their own.
    const sourceOptions = distinctSources(applications);
    const campaignOptions = distinctCampaigns(applications);

    const stats = {
        total: applications.length,
        pending: applications.filter(a => a.status === 'PENDING').length,
        approved: applications.filter(a => a.status === 'APPROVED').length,
        invited: applications.filter(a => a.status === 'INVITED').length,
        signedUp: applications.filter(a => a.status === 'SIGNED_UP').length,
    };

    // Login Screen
    if (!isAuthenticated) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center p-4">
                <GlassPanel className="p-8 max-w-md w-full">
                    <div className="flex flex-col items-center mb-6">
                        <Image
                            src="/tora_logo_v2.png"
                            alt="TORA"
                            width={160}
                            height={53}
                            className="mb-4"
                        />
                        <h1
                            className="text-xl text-white text-center uppercase tracking-wide"
                            style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                        >
                            Admin Login
                        </h1>
                    </div>
                    <form onSubmit={handleLogin} className="space-y-6">
                        <InfraredInput
                            type="password"
                            placeholder="Admin Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="text-center"
                        />
                        {error && (
                            <p className="text-red-400 text-sm text-center">{error}</p>
                        )}
                        <InfraredButton type="submit" className="w-full">
                            LOGIN
                        </InfraredButton>
                    </form>
                </GlassPanel>
            </div>
        );
    }

    // Dashboard Screen
    return (
        <div className="min-h-screen bg-black p-4 md:p-8">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex justify-between items-start mb-8">
                    <div className="flex flex-col items-start">
                        <Image
                            src="/tora_logo_v2.png"
                            alt="TORA"
                            width={160}
                            height={53}
                            className="mb-2"
                        />
                        <h1
                            className="text-xl text-white uppercase tracking-wide"
                            style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                        >
                            Waitlist Manager
                        </h1>
                    </div>
                    <div className="flex items-center gap-4">
                        <a
                            href="/admin/verification"
                            className={`flex items-center gap-2 px-4 py-2 rounded text-sm uppercase tracking-wide transition-colors ${
                                verifyPendingCount
                                    ? 'bg-infrared text-white'
                                    : 'bg-white/5 text-white/60 hover:bg-white/10'
                            }`}
                            style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                        >
                            Verification
                            {verifyPendingCount ? (
                                <span className="min-w-5 h-5 px-1 rounded-full bg-white text-black text-xs font-bold flex items-center justify-center">
                                    {verifyPendingCount}
                                </span>
                            ) : null}
                        </a>
                        <AdminPushToggle />
                        <button
                            onClick={handleLogout}
                            className="text-white/60 hover:text-white text-sm uppercase tracking-wide"
                            style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                        >
                            Logout
                        </button>
                    </div>
                </div>

                {/* View toggle + role filter */}
                <div className="flex flex-wrap items-center gap-2 mb-6">
                    {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => (
                        <button
                            key={v}
                            onClick={() => { setView(v); if (v === 'insights') setInsightsOpened(true); }}
                            className={`px-4 py-2 rounded text-xs uppercase tracking-wider transition-colors ${view === v ? 'bg-white/10 text-white border border-white/20' : 'text-white/50 hover:text-white border border-white/10'}`}
                            style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                        >
                            {VIEWS[v]}
                            {v === 'applications' && !!drafts?.length && (
                                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-infrared px-1 align-middle text-[11px] font-bold text-white" title="Artists added by agents, waiting for review">{drafts.length}</span>
                            )}
                            {v === 'moderation' && openReports > 0 && (
                                <span className="ml-2 inline-block h-2 w-2 rounded-full bg-red-500 align-middle" aria-label={`${openReports} open reports`} />
                            )}
                        </button>
                    ))}
                    {view === 'applications' && (
                        <div className="flex gap-2 overflow-x-auto items-center md:ml-auto">
                            <span className="text-white/40 text-xs uppercase tracking-wider mr-1 whitespace-nowrap">Role</span>
                            {['all', 'Artist', 'Agent', 'Promoter', 'Venue'].map(r => (
                                <button
                                    key={r}
                                    onClick={() => setRoleFilter(r.toLowerCase())}
                                    className={`px-3 py-2 rounded text-xs uppercase tracking-wider transition-colors whitespace-nowrap ${
                                        roleFilter === r.toLowerCase()
                                            ? 'bg-infrared text-white'
                                            : 'bg-white/5 text-white/60 hover:bg-white/10'
                                    }`}
                                    style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                                >
                                    {r}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {view === 'recap' && <RecapView applications={applications} />}
                {insightsOpened && <div hidden={view !== 'insights'}><InsightsView /></div>}
                {view === 'organisations' && <OrganisationsView />}
                {view === 'referrals' && <ReferralRewardsView />}
                {view === 'moderation' && <ModerationView endpoint="/api/admin/moderation" reports={reports} onChange={setReports} loadError={reportsError} />}

                {view === 'applications' && (<>
                {/* Stats */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
                    <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                        <div className="text-white/60 text-xs uppercase mb-1">Total</div>
                        <div className="text-white text-2xl font-bold">{stats.total}</div>
                    </div>
                    <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-4">
                        <div className="text-yellow-300/60 text-xs uppercase mb-1">Pending</div>
                        <div className="text-yellow-300 text-2xl font-bold">{stats.pending + (drafts?.length ?? 0)}</div>
                        {!!drafts?.length && <div className="text-yellow-300/50 text-[11px] mt-0.5">incl. {drafts.length} added by agents</div>}
                    </div>
                    <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4">
                        <div className="text-green-300/60 text-xs uppercase mb-1">Approved</div>
                        <div className="text-green-300 text-2xl font-bold">{stats.approved}</div>
                    </div>
                    <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
                        <div className="text-blue-300/60 text-xs uppercase mb-1">Invited</div>
                        <div className="text-blue-300 text-2xl font-bold">{stats.invited}</div>
                    </div>
                    <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-4">
                        <div className="text-purple-300/60 text-xs uppercase mb-1">Signed Up</div>
                        <div className="text-purple-300 text-2xl font-bold">{stats.signedUp}</div>
                    </div>
                </div>

                {/* Invite all approved */}
                {(stats.approved > 0 || bulk) && (
                    <div className="mb-6 bg-blue-500/5 border border-blue-500/20 rounded-xl p-4">
                        <div className="flex flex-col md:flex-row md:items-center gap-3">
                            <div className="flex-1">
                                <div className="text-blue-300 text-sm font-semibold uppercase tracking-wide">
                                    Launch day
                                </div>
                                <div className="text-white/50 text-xs mt-1">
                                    Sends the invitation email (with code) to every APPROVED applicant, one per second, using each row&apos;s package dropdown. Already-invited rows are skipped, so it is safe to re-run.
                                </div>
                            </div>
                            <button
                                onClick={handleInviteAll}
                                disabled={!!bulk?.running || stats.approved === 0}
                                className="px-5 py-2.5 bg-blue-500/20 hover:bg-blue-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-blue-300 border border-blue-500/30 rounded text-sm font-semibold transition-colors whitespace-nowrap"
                            >
                                {bulk?.running
                                    ? `SENDING ${bulk.results.length} / ${bulk.total}…`
                                    : `INVITE ALL APPROVED (${stats.approved})`}
                            </button>
                        </div>

                        {bulk && (() => {
                            const count = (s: BulkResult['status']) => bulk.results.filter(r => r.status === s).length;
                            const problems = bulk.results.filter(r => r.status !== 'invited' && r.status !== 'skipped');
                            const pct = bulk.total ? Math.round((bulk.results.length / bulk.total) * 100) : 0;
                            return (
                                <div className="mt-4">
                                    <div className="h-1.5 bg-white/10 rounded overflow-hidden">
                                        <div className="h-full bg-blue-400 transition-all" style={{ width: `${pct}%` }} />
                                    </div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2">
                                        <span className="text-white/60">{bulk.results.length} / {bulk.total} processed</span>
                                        <span className="text-green-300">{count('invited')} sent</span>
                                        {count('skipped') > 0 && <span className="text-white/40">{count('skipped')} skipped (already handled)</span>}
                                        {count('invited_email_failed') > 0 && <span className="text-yellow-300">{count('invited_email_failed')} invited but email failed</span>}
                                        {count('failed') > 0 && <span className="text-red-300">{count('failed')} failed</span>}
                                        {!bulk.running && (
                                            <button onClick={() => setBulk(null)} className="text-white/40 hover:text-white/70 underline">dismiss</button>
                                        )}
                                    </div>
                                    {problems.length > 0 && (
                                        <div className="mt-3 max-h-48 overflow-y-auto border border-white/10 rounded divide-y divide-white/5 text-xs">
                                            {problems.map(r => (
                                                <div key={r.id} className="px-3 py-2 flex flex-col md:flex-row md:items-center gap-1 md:gap-3">
                                                    <span className={r.status === 'failed' ? 'text-red-300' : 'text-yellow-300'}>
                                                        {r.status === 'failed' ? 'FAILED' : 'EMAIL FAILED'}
                                                    </span>
                                                    <span className="text-white">{r.name}</span>
                                                    <span className="text-white/50">{r.email}</span>
                                                    {r.code && <span className="text-white/70 font-mono">{r.code}</span>}
                                                    <span className="text-white/40 md:ml-auto">{r.error}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {!bulk.running && problems.length > 0 && (
                                        <div className="text-white/40 text-xs mt-2">
                                            &ldquo;Email failed&rdquo; rows are INVITED with the code shown; relay it by hand. &ldquo;Failed&rdquo; rows are still APPROVED; press the button again to retry just those.
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                )}

                {/* Filters */}
                <div className="flex flex-col md:flex-row gap-4 mb-6">
                    <div className="flex gap-2 overflow-x-auto">
                        {FILTERS.map(f => (
                            <button
                                key={f}
                                onClick={() => setFilter(f)}
                                className={`px-4 py-2 rounded text-sm uppercase tracking-wide transition-colors whitespace-nowrap ${
                                    filter === f
                                        ? 'bg-infrared text-white'
                                        : 'bg-white/5 text-white/60 hover:bg-white/10'
                                }`}
                            >
                                {f.replace('_', ' ')}
                            </button>
                        ))}
                    </div>
                    <select
                        value={sourceFilter}
                        onChange={(e) => setSourceFilter(e.target.value)}
                        aria-label="Filter by campaign source"
                        className="px-3 py-2 bg-white/5 border border-white/10 rounded text-white text-sm focus:outline-none focus:border-infrared/50 appearance-none cursor-pointer"
                        style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                    >
                        <option value="all" className="bg-black text-white">All sources</option>
                        {sourceOptions.map((sopt) => (
                            <option key={sopt} value={sopt} className="bg-black text-white">
                                {sopt === DIRECT ? 'Direct' : sopt}
                            </option>
                        ))}
                    </select>
                    <select
                        value={campaignFilter}
                        onChange={(e) => setCampaignFilter(e.target.value)}
                        aria-label="Filter by campaign"
                        className="px-3 py-2 bg-white/5 border border-white/10 rounded text-white text-sm focus:outline-none focus:border-infrared/50 appearance-none cursor-pointer"
                        style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                    >
                        <option value="all" className="bg-black text-white">All campaigns</option>
                        {campaignOptions.map((copt) => (
                            <option key={copt} value={copt} className="bg-black text-white">{copt}</option>
                        ))}
                    </select>
                    <input
                        type="text"
                        placeholder="Search by name, email, role, city..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="flex-1 px-4 py-2 bg-white/5 border border-white/10 rounded text-white placeholder-white/40 focus:outline-none focus:border-infrared/50"
                    />
                </div>

                {/* Artists added by agents: reviewed here, approve/reject has its own rules */}
                {/* Stays mounted when the last one is handled, so its notice is still read. */}
                {(drafts || draftsError) && (
                    <div className={filteredDrafts.length > 0 ? 'mb-6' : undefined}>
                        {filteredDrafts.length > 0 && (
                            <div className="text-white/50 text-xs uppercase tracking-wider mb-3" style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}>
                                Added by agents · waiting for review ({filteredDrafts.length})
                            </div>
                        )}
                        <ArtistDraftsView endpoint="/api/admin/artist-drafts" drafts={drafts ? filteredDrafts : null} onChange={setDrafts} loadError={draftsError} hideEmpty />
                    </div>
                )}

                {/* Applications List */}
                {loading ? (
                    <div className="py-12">
                        <TORALoader size={48} label="Loading applications..." />
                    </div>
                ) : filteredApplications.length === 0 ? (
                    filteredDrafts.length === 0 && <div className="text-center text-white/60 py-12">No applications found</div>
                ) : (
                    <div className="space-y-4">
                        {filteredApplications.map((app) => (
                            <motion.div
                                key={app.id}
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`relative bg-white/5 border border-white/10 rounded-xl p-6 hover:bg-white/[0.07] transition-[background-color,box-shadow] duration-500 ${flashId === app.id ? 'ring-2 ring-[#FF3366]/60' : ''}`}
                            >
                                {/* Remove single waitlist row (does NOT touch the user account or
                                    any other rows for the same email — for that, use Delete (GDPR)) */}
                                <button
                                    onClick={() => handleRemoveRow(app)}
                                    className="absolute bottom-3 right-3 w-7 h-7 flex items-center justify-center text-white/30 hover:text-white/80 hover:bg-white/10 rounded transition-colors"
                                    title="Remove this waitlist row only (not a GDPR action)"
                                    aria-label="Remove row"
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="6" x2="6" y2="18"></line>
                                        <line x1="6" y1="6" x2="18" y2="18"></line>
                                    </svg>
                                </button>

                                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                                    {/* Left: Application Details */}
                                    <div className="flex-1 space-y-2">
                                        <div className="flex flex-wrap items-center gap-3">
                                            <h3
                                                className="text-white text-2xl font-bold uppercase tracking-wide"
                                                style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                                            >
                                                {app.profile_name || `${app.first_name} ${app.last_name}`}
                                            </h3>
                                            <span
                                                className="px-2 py-1 rounded text-xs uppercase font-semibold"
                                                style={{
                                                    backgroundColor: `${getRoleColor(app.role)}20`,
                                                    color: getRoleColor(app.role),
                                                    border: `1px solid ${getRoleColor(app.role)}40`
                                                }}
                                            >
                                                {app.role}
                                            </span>
                                            {isRadio(app) ? (
                                                <span className="whitespace-nowrap px-2 py-1 rounded text-xs uppercase font-semibold bg-amber-400/15 text-amber-300 border border-amber-400/30">
                                                    Radio station
                                                </span>
                                            ) : app.role === 'Promoter' && PROMOTER_KIND_LABELS[app.promoter_kind || ''] && (
                                                <span className="whitespace-nowrap px-2 py-1 rounded text-xs uppercase bg-white/5 text-white/60 border border-white/15">
                                                    {PROMOTER_KIND_LABELS[app.promoter_kind || '']}
                                                </span>
                                            )}
                                            <span className={`px-2 py-1 rounded text-xs uppercase ${getStatusColor(app.status || 'PENDING')}`}>
                                                {app.status || 'PENDING'}
                                            </span>
                                            {app.application_type === 'ADD_PROFILE' && (
                                                addProfileAccountMatches(app, applications) ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-500/20 text-blue-400 ml-2">
                                                        Additional Profile
                                                    </span>
                                                ) : (
                                                    <span
                                                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-400 border border-red-500/40 ml-2"
                                                        title="This row asks for a profile on an existing account, but no account for this email was found in the waitlist. Verify before inviting — the backend will refuse a mismatch."
                                                    >
                                                        Additional Profile — unverified account
                                                    </span>
                                                )
                                            )}
                                            {/* ACCEPTANCE CRITERIA (source badge)
                                                J1. Always present, so a row is never ambiguous:
                                                    a campaign name, or DIRECT when there is none.
                                                J2. Direct is muted; a real campaign is highlighted,
                                                    so Mixmag rows are scannable at a glance. */}
                                            <span
                                                className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide ${
                                                    sourceKey(app.attribution) === DIRECT
                                                        ? 'bg-white/5 text-white/35'
                                                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                }`}
                                                title={[mediumLabel(app.attribution), referrerLabel(app.attribution)].filter(Boolean).join(' · ') || undefined}
                                            >
                                                {sourceLabel(app.attribution)}
                                            </span>
                                        </div>
                                        <div className="text-white/60 text-sm">
                                            <span className="text-white/40">Legal name:</span> <span className="text-white/60">{app.first_name} {app.last_name}</span>
                                        </div>
                                        <div className="text-white/60 text-sm">
                                            {app.city}, {app.country}
                                        </div>
                                        <div className="text-white/40 text-sm">
                                            {app.genres}
                                        </div>
                                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-white/40 text-xs">
                                            <span className="flex items-center gap-1.5">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                                                    <polyline points="22,6 12,13 2,6"></polyline>
                                                </svg>
                                                {app.email}
                                            </span>
                                            <span className="flex items-center gap-1.5">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                                                </svg>
                                                {app.phone_number}
                                            </span>
                                            {app.instagram && (
                                                <a
                                                    href={`https://instagram.com/${app.instagram.replace('@', '')}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1.5 hover:text-white/60 transition-colors"
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                                                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                                                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                                                    </svg>
                                                    Instagram
                                                </a>
                                            )}
                                            {app.soundcloud && (
                                                <a
                                                    href={app.soundcloud.startsWith('http') ? app.soundcloud : `https://soundcloud.com/${app.soundcloud}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1.5 hover:text-white/60 transition-colors"
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                                        <path d="M1.175 12.225c-.051 0-.094.046-.101.1l-.233 2.154.233 2.105c.007.058.05.098.101.098.05 0 .09-.04.099-.098l.255-2.105-.255-2.154c-.009-.054-.049-.1-.099-.1zm1.378.123c-.058 0-.102.046-.113.105l-.193 1.726.193 1.683c.011.059.055.109.113.109.057 0 .102-.046.113-.109l.217-1.683-.217-1.726c-.011-.059-.056-.105-.113-.105zm1.373.114c-.062 0-.113.05-.122.114l-.177 1.712.177 1.669c.009.064.06.118.122.118.063 0 .113-.054.123-.118l.195-1.669-.195-1.712c-.01-.064-.06-.114-.123-.114zm1.37.099c-.066 0-.118.054-.127.118l-.161 1.613.161 1.614c.009.064.061.114.127.114.066 0 .119-.05.128-.114l.18-1.614-.18-1.613c-.009-.064-.062-.118-.128-.118zm1.364.114c-.07 0-.126.058-.135.132l-.146 1.499.146 1.501c.009.074.065.132.135.132.07 0 .126-.058.135-.132l.163-1.501-.163-1.499c-.009-.074-.065-.132-.135-.132zm1.361.117c-.074 0-.132.062-.14.136l-.132 1.382.132 1.386c.008.074.066.132.14.132.075 0 .132-.058.14-.132l.148-1.386-.148-1.382c-.008-.074-.065-.136-.14-.136zm1.357.136c-.079 0-.14.066-.149.15l-.114 1.246.114 1.251c.009.083.07.149.149.149.079 0 .14-.066.149-.149l.127-1.251-.127-1.246c-.009-.084-.07-.15-.149-.15zm1.35.144c-.083 0-.149.07-.158.158l-.105 1.102.105 1.106c.009.089.075.154.158.154.084 0 .15-.065.159-.154l.117-1.106-.117-1.102c-.009-.088-.075-.158-.159-.158zm1.347.154c-.088 0-.158.074-.167.166l-.09.948.09.953c.009.092.079.162.167.162.087 0 .157-.07.166-.162l.1-.953-.1-.948c-.009-.092-.079-.166-.166-.166zm1.344.167c-.092 0-.166.078-.175.174l-.075.807.075.812c.009.096.083.17.175.17.091 0 .165-.074.174-.17l.084-.812-.084-.807c-.009-.096-.083-.174-.174-.174zm1.341.174c-.096 0-.17.082-.179.178l-.066.629.066.632c.009.1.083.174.179.174.095 0 .169-.078.178-.174l.075-.632-.075-.629c-.009-.096-.083-.178-.178-.178zm1.337.185c-.1 0-.174.086-.183.186l-.056.444.056.447c.009.1.083.182.183.182.099 0 .173-.082.182-.182l.062-.447-.062-.444c-.009-.1-.083-.186-.182-.186zm3.685-2.426c-.439 0-.858.089-1.24.252-.106-.957-.942-1.712-1.954-1.712-.184 0-.36.028-.525.078-.096.029-.122.063-.126.127v6.782c0 .065.052.123.118.131 0 0 3.704.009 3.727.009.932 0 1.686-.754 1.686-1.686 0-.931-.754-1.686-1.686-1.686z"/>
                                                    </svg>
                                                    SoundCloud
                                                </a>
                                            )}
                                            {app.resident_advisor && app.resident_advisor.trim() !== '' && (
                                                <a
                                                    href={app.resident_advisor.startsWith('http')
                                                        ? app.resident_advisor
                                                        : `https://ra.co/dj/${convertToRASlug(app.resident_advisor || app.profile_name)}`
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1.5 hover:text-white/60 transition-colors"
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                        <rect x="2" y="2" width="20" height="20" rx="2" ry="2"/>
                                                        <path d="M7 8h3c1.1 0 2 .9 2 2v0c0 1.1-.9 2-2 2H9v2"/>
                                                        <path d="M14 8h2l2 6m-2-6v6"/>
                                                    </svg>
                                                    RA
                                                </a>
                                            )}
                                        </div>
                                        <div className="text-white/30 text-xs">
                                            Applied: {new Date(app.created_at).toLocaleString()}
                                            {campaignDetail(app.attribution) && (
                                                <span className="ml-2 text-white/40">· {campaignDetail(app.attribution)}</span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Right: Actions */}
                                    <div className="flex flex-col gap-2 min-w-[200px]">
                                        {(app.status === 'PENDING' || !app.status) && (
                                            <>
                                                <button
                                                    onClick={() => handleApprove(app)}
                                                    className="px-4 py-2 bg-green-500/20 hover:bg-green-500/30 text-green-300 border border-green-500/30 rounded text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                                                >
                                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                        <polyline points="20 6 9 17 4 12"></polyline>
                                                    </svg>
                                                    APPROVE
                                                </button>
                                                <button
                                                    onClick={() => handleDecline(app)}
                                                    className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 rounded text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                                                >
                                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                        <line x1="18" y1="6" x2="6" y2="18"></line>
                                                        <line x1="6" y1="6" x2="18" y2="18"></line>
                                                    </svg>
                                                    DECLINE
                                                </button>
                                            </>
                                        )}
                                        {app.status === 'APPROVED' && (
                                            <>
                                                {app.application_type !== 'ADD_PROFILE' && (
                                                    <select
                                                        value={invitationPackages[app.id] || 'STANDARD'}
                                                        onChange={(e) => setInvitationPackages(prev => ({ ...prev, [app.id]: e.target.value }))}
                                                        className="px-3 py-2 bg-white/5 border border-white/10 rounded text-white text-sm focus:outline-none focus:border-blue-500/50 appearance-none cursor-pointer"
                                                        style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                                                    >
                                                        <option value="FOUNDING" className="bg-black text-white">FOUNDING</option>
                                                        <option value="LAUNCH" className="bg-black text-white">LAUNCH</option>
                                                        <option value="STANDARD" className="bg-black text-white">{`STANDARD (${STANDARD_NOTE})`}</option>
                                                        {/* Shown as Ambassador since 2026-12-17; the stored package stays INFLUENCER. */}
                                                        <option value="INFLUENCER" className="bg-black text-white">AMBASSADOR</option>
                                                        <option value="ADMIN" className="bg-black text-white">ADMIN</option>
                                                    </select>
                                                )}
                                                {app.application_type !== 'ADD_PROFILE' && (
                                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-white/60" title="Unticked: profile, verification and public page now; the app opens at launch">
                                                        <input
                                                            type="checkbox"
                                                            checked={!!fullAccess[app.id]}
                                                            onChange={(e) => setFullAccess(prev => ({ ...prev, [app.id]: e.target.checked }))}
                                                        />
                                                        Full access now (friend)
                                                    </label>
                                                )}
                                                {app.role === 'Promoter' && (
                                                    <select
                                                        value={app.promoter_kind || ''}
                                                        disabled={savingKindId === app.id}
                                                        onChange={(e) => handlePromoterKind(app, e.target.value || null)}
                                                        className="px-3 py-2 bg-white/5 border border-white/10 rounded text-white text-sm focus:outline-none focus:border-blue-500/50 appearance-none cursor-pointer"
                                                        style={{ fontFamily: 'var(--font-rajdhani), sans-serif' }}
                                                    >
                                                        <option value="" className="bg-black text-white">TYPE: NOT SET</option>
                                                        {Object.entries(PROMOTER_KIND_LABELS).map(([k, label]) => (
                                                            <option key={k} value={k} className="bg-black text-white">{`TYPE: ${label.toUpperCase()}`}</option>
                                                        ))}
                                                    </select>
                                                )}
                                                {app.role === 'Venue' && (
                                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-white/60" title="Joins as a Promoter of kind radio station">
                                                        <input
                                                            type="checkbox"
                                                            checked={isRadio(app)}
                                                            disabled={savingKindId === app.id}
                                                            onChange={(e) => handlePromoterKind(app, e.target.checked ? 'RADIO' : null)}
                                                        />
                                                        Radio station
                                                    </label>
                                                )}
                                                <button
                                                    onClick={() => handleSendInvitation(app)}
                                                    className="px-4 py-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/30 rounded text-sm font-semibold transition-colors flex items-center justify-center gap-2 w-full"
                                                >
                                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                        <path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                                                    </svg>
                                                    SEND INVITATION
                                                </button>
                                            </>
                                        )}
                                        {app.status === 'INVITED' && app.coupon_code && (
                                            <div className="text-blue-300 text-sm">
                                                <div>Coupon: {app.coupon_code}</div>
                                                <div className="text-white/40 text-xs mt-1">
                                                    Sent: {app.invited_at ? new Date(app.invited_at).toLocaleString() : 'N/A'}
                                                </div>
                                                {!!app.reminder_count && (
                                                    <div className="text-white/40 text-xs mt-1">
                                                        Reminded {app.reminder_count}/3{app.last_reminder_at ? ` · ${new Date(app.last_reminder_at).toLocaleDateString()}` : ''}
                                                    </div>
                                                )}
                                                {envMode === 'production' && app.application_type !== 'ADD_PROFILE' && (app.reminder_count ?? 0) < 3 && (
                                                    <button
                                                        onClick={() => handleRemind(app)}
                                                        disabled={remindingId !== null}
                                                        className="mt-2 disabled:opacity-50 px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded text-xs font-semibold transition-colors w-full"
                                                    >
                                                        Send reminder
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        {app.status === 'SIGNED_UP' && (
                                            <div className="text-purple-300 text-sm text-center py-2 flex items-center justify-center gap-2">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="20 6 9 17 4 12"></polyline>
                                                </svg>
                                                Active User
                                            </div>
                                        )}

                                        {/* Always available — GDPR Article 17 deletion. Last in the column,
                                            visually subdued so it does not invite accidental clicks. */}
                                        <button
                                            onClick={() => handleDeleteGdpr(app)}
                                            className="px-3 py-1.5 mt-2 bg-red-900/10 hover:bg-red-900/30 text-red-400/80 hover:text-red-300 border border-red-900/30 rounded text-[11px] uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
                                            title="Permanently delete this user and all related data (GDPR Article 17)"
                                        >
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                <polyline points="3 6 5 6 21 6"></polyline>
                                                <path d="M19 6l-2 14a2 2 0 01-2 2H9a2 2 0 01-2-2L5 6"></path>
                                            </svg>
                                            Delete (GDPR)
                                        </button>
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                )}
                </>)}
            </div>
        </div>
    );
}
