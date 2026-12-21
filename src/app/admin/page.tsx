"use client";

import { useState, useEffect, useRef, useMemo, useDeferredValue } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { RecapView } from "./RecapView";
import { InsightsView } from "./InsightsView";
import { ModerationView, fetchReports, type Report } from "./ModerationView";
import { OrganisationsView } from "./OrganisationsView";
import { ReferralRewardsView } from "./ReferralRewardsView";
import { DraftDetail, DraftAvatar, DRAFT_STAGE_LABEL, draftDate, fetchDrafts, type ArtistDraft, type DraftStage } from "./ArtistDraftsView";
import { VerificationView, fetchVerificationQueue, type PendingProfile } from "./VerificationView";
import { PublicPagesView } from "./PublicPagesView";
import { AdminPushToggle, isStandalone } from "./AdminPushToggle";
import { roleColor } from "@/lib/roleColors";
import { normLang } from "@/lib/langCode";
import { timeAgo, calendarDay } from "./timeAgo";
import { TAG, CHIP, TH, TD, HEAD, BODY, initials, box } from "./ui";
import { roleName } from "@/lib/roleName";
import { noProfileReason } from "@/lib/noProfileReason";
import { isRadio as isRadioKind, inviteRole as inviteRoleOf, inviteKind as inviteKindOf } from "@/lib/promoterKind";
import { instagramUrl } from "./instagramUrl";
import { raProfileUrl } from "@/lib/publicProfile";
import {
    type RowAttribution, sourceKey, sourceLabel, campaignDetail, mediumLabel, referrerLabel,
    distinctSources, distinctCampaigns, matchesAttribution, DIRECT,
} from "./attribution";
import Image from "next/image";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InfraredInput } from "@/components/ui/InfraredInput";
import { InfraredButton } from "@/components/ui/InfraredButton";
import { TORALoader } from "@/components/ui/TORALoader";

// All waitlist reads/writes now go through /api/admin/waitlist[/:id]
// (Next.js proxy → backend service_role). Direct anon Supabase reads
// stopped working when we enabled RLS to close the PII leak.
const envMode = process.env.NEXT_PUBLIC_ENV_MODE || 'production';

// The app's promoterKind values, as the admin shows them.
const PROMOTER_KIND_LABELS: Record<string, string> = { PERSON: 'Person', BRAND: 'Party brand', RADIO: 'Radio station' };

// Backend refusal codes for POST /waitlist/:id/remind, as admin alerts.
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
    status: 'invited' | 'invited_email_failed' | 'invited_no_profile' | 'skipped' | 'failed';
    code?: string;
    error?: string;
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
    // Booking offers emailed to this address before the applicant joined,
    // oldest first (backend). Approving delivers them to the artist's Bookings.
    external_offers?: { from: string; role: string; date: string }[];
    // What Standard gives this person (backend standardPackage): FOUNDING / LAUNCH / STANDARD.
    standard_package?: string;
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

// The rows that hold an account (INVITED or SIGNED_UP), by email.
const hasAccountStatus = (a: Application) => a.status === "INVITED" || a.status === "SIGNED_UP";
type AccountRows = Map<string, Application[]>;
// One line of the applications list: an application, or an artist profile an
// agent added (no application of its own), at the date it sorts by.
type Row = { id: string; at: string } & ({ kind: 'app'; app: Application } | { kind: 'draft'; stage: DraftStage; draft: ArtistDraft });
type DraftRow = Extract<Row, { kind: 'draft' }>;
function accountRows(all: Application[]): AccountRows {
    const rows: AccountRows = new Map();
    for (const a of all) {
        const email = normEmail(a.email);
        if (!email || !hasAccountStatus(a)) continue;
        const list = rows.get(email);
        if (list) list.push(a); else rows.set(email, [a]);
    }
    return rows;
}

// The other account rows for this email (the row itself does not count).
const othersOnAccount = (app: Application, accounts: AccountRows) =>
    (accounts.get(normEmail(app.email)) || []).filter(o => o.id !== app.id);

function addProfileAccountMatches(app: Application, accounts: AccountRows): boolean {
    return !!app.existing_user_id && othersOnAccount(app, accounts).length > 0;
}

// Status tabs, in order; ?filter= deep links pick one of them.
const FILTERS = ['pending', 'approved', 'invited', 'signed_up', 'declined', 'all'];
const STATUS_LABELS: Record<string, string> = { PENDING: 'Pending', APPROVED: 'Approved', INVITED: 'Invited', SIGNED_UP: 'Signed up', DECLINED: 'Declined' };
const filterLabel = (f: string) => (f === 'all' ? 'All' : STATUS_LABELS[f.toUpperCase()]);
// Promoter kind: the applicant's choice on the form, or the admin's on the row
// (saved on the row). The rule itself lives in lib/promoterKind.
const isRadio = (a: Application) => isRadioKind(a.role, a.promoter_kind);
const inviteRole = (a: Application) => inviteRoleOf(a.role, a.promoter_kind);
const inviteKind = (a: Application) => inviteKindOf(a.role, a.promoter_kind);

// Normalised once, as rows arrive: no status is a pending row, and the app's
// "PROMOTER" reads as the website's "Promoter".
const withStatus = (r: Application): Application => ({ ...r, status: r.status || 'PENDING', role: roleName(r.role) });

// Invitation packages, as the admin names them. Standard lets the backend pick
// the gift by date: 3 months (Founding) before launch, 1 month (Launch) for
// applications in the launch window, then none; its label names each row's
// pick (standard_package from the waitlist endpoint, see packageLabel). A chosen 3 or
// 1 month keeps the Founding / Launch title only when the date earns it;
// otherwise the backend saves GIFT_3M / GIFT_1M, a plain gift with no badge
// (founder, 2026-12-21).
// INFLUENCER is shown as Ambassador; the stored package stays INFLUENCER.
const PACKAGE_LABELS: Record<string, string> = { STANDARD: 'Standard', FOUNDING: '3 months Premium', LAUNCH: '1 month Premium', INFLUENCER: 'Ambassador (12 months)', ADMIN: 'Admin' };
const STANDARD_NOW: Record<string, string> = { FOUNDING: 'Standard (Founding member)', LAUNCH: 'Standard (Launch)' };

const nameOf = (a: Application) => a.profile_name || `${a.first_name} ${a.last_name}`;
const withHttp = (url: string) => { const u = url.trim(); return /^https?:\/\//i.test(u) ? u : `https://${u}`; };
// A handle ("@foo", "foo") or a pasted link, with or without https://.
const profileUrl = (value: string, domain: RegExp, toUrl: (handle: string) => string) => {
    const v = value.trim();
    return /^https?:\/\//i.test(v) || domain.test(v) ? withHttp(v) : toUrl(v.replace(/^@+/, ''));
};
// "Direct", or where the visit came from.
const sourceText = (a: Application) => (sourceKey(a.attribution) === DIRECT ? 'Direct' : sourceLabel(a.attribution));

// "ja" or the site's "JP" → "Japanese", "zh-Hant" → "Traditional Chinese".
function languageName(code?: string | null): string | null | undefined {
    if (!code) return code;
    const app = normLang(code);
    // normLang falls back to English: an unknown code is shown as it is.
    if (app === 'en' && !/^en\b/i.test(code)) return code;
    try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(app) || app; } catch { return app; }
}


// The dashboard's views, in tab order, with their labels.
const VIEWS = { applications: 'Applications', recap: 'Recap', insights: 'Insights', moderation: 'Moderation', organisations: 'Agencies', referrals: 'Referrals', publicPages: 'Public pages', verification: 'Verification' } as const;

export default function AdminDashboard() {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [applications, setApplications] = useState<Application[]>([]);
    const [loading, setLoading] = useState(false);
    const [flashId, setFlashId] = useState<string | null>(null);
    const [filter, setFilter] = useState("pending");
    // The row open in the detail panel (desktop) or sheet (phone), its "⋯" menu, and the phone view menu.
    const [selectedId, setSelectedId] = useState<string | null>(null);
    // The open "⋯" menu: its row, and whether it opens upwards (near the bottom of the screen).
    const [menu, setMenu] = useState<{ id: string; up: boolean } | null>(null);
    const menuId = menu?.id ?? null;
    const menuOpen = useRef(false);
    menuOpen.current = menuId !== null;
    // One list is built: the table from md up, one-line rows below. From lg
    // the detail sits beside the list, from md it is a side drawer (the same
    // breakpoints as the CSS). The dashboard renders after the session check,
    // so these are known by then.
    const isDesktop = useMediaQuery('(min-width: 768px)');
    const isWide = useMediaQuery('(min-width: 1024px)');
    const [phoneMenu, setPhoneMenu] = useState(false);
    // A short line at the bottom of the screen ("Email copied").
    const [toast, setToast] = useState<string | null>(null);
    const showToast = (text: string, ms = 2000) => {
        setToast(text);
        setTimeout(() => setToast(t => (t === text ? null : t)), ms);
    };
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
    const [savingKindId, setSavingKindId] = useState<string | null>(null);
    const [view, setView] = useState<keyof typeof VIEWS>('applications');
    // Insights stays mounted once opened, so its numbers and open lists survive a tab switch.
    const [insightsOpened, setInsightsOpened] = useState(false);
    // Profiles waiting for an identity decision: the Verification view and its nav count.
    const [verifyQueue, setVerifyQueue] = useState<PendingProfile[] | null>(null);
    const [verifyError, setVerifyError] = useState<string | null>(null);
    const verifyPendingCount = verifyQueue?.length ?? 0;
    // What Standard gives today (FOUNDING / LAUNCH / STANDARD), from the server's phase.
    const [autoPackage, setAutoPackage] = useState<string | null>(null);
    // Standard names what it gives: per row from the backend's own rule
    // (existing account, launch window by application date), else today's phase.
    const packageLabel = (k: string, app?: Application) => (k !== 'STANDARD'
        ? PACKAGE_LABELS[k] || k
        : STANDARD_NOW[app?.standard_package ?? autoPackage ?? ''] || PACKAGE_LABELS.STANDARD);
    // One moderation queue (profiles, messages, posts) feeds the tab and its dot.
    const [reports, setReports] = useState<Report[] | null>(null);
    const [reportsError, setReportsError] = useState<string | null>(null);
    // Artist profiles agents built before the artist joined, waiting for TORA's approval.
    const [drafts, setDrafts] = useState<ArtistDraft[] | null>(null);
    const [draftsError, setDraftsError] = useState<string | null>(null);
    // Approved drafts the artist has not accepted yet (status PENDING).
    const [waitingDrafts, setWaitingDrafts] = useState<ArtistDraft[]>([]);
    const loadWaitingDrafts = () => fetchDrafts("/api/admin/artist-drafts?status=PENDING").then(setWaitingDrafts).catch(() => { /* the list is a convenience */ });
    // Drafts the artist accepted: they joined without an application, so no waitlist row shows them.
    const [joinedDrafts, setJoinedDrafts] = useState<ArtistDraft[]>([]);
    const openReports = (reports || []).filter((r) => r.status === 'OPEN').length;
    // "Invite all approved" run: null when idle; results accumulate batch by batch.
    const [bulk, setBulk] = useState<{
        running: boolean;
        total: number;
        results: BulkResult[];
    } | null>(null);

    const selectView = (v: keyof typeof VIEWS) => {
        setView(v);
        if (v === 'insights') setInsightsOpened(true);
        setPhoneMenu(false);
    };

    // A click outside closes the row menu; Escape closes the menu, then the detail.
    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            if (!(e.target as Element | null)?.closest?.('[data-row-menu]')) setMenu(null);
        };
        const onKey = (e: KeyboardEvent) => {
            // Escape inside a text field or select belongs to the field.
            if (e.key !== 'Escape' || (e.target as Element | null)?.closest?.('input:not([type=checkbox]), select, textarea')) return;
            if (menuOpen.current) setMenu(null);
            else { setSelectedId(null); setPhoneMenu(false); }
        };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
    }, []);

    // A menu belongs to a row on screen: a new tab, filter or view closes it.
    useEffect(() => { setMenu(null); }, [filter, roleFilter, sourceFilter, campaignFilter, searchQuery, view]);

    // TORA Admin notifications open /admin?filter=pending (or signed_up), or
    // ?view=verification (by way of /admin/verification).
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const f = params.get('filter');
        if (f && FILTERS.includes(f)) setFilter(f);
        const v = params.get('view');
        if (v && Object.hasOwn(VIEWS, v)) selectView(v as keyof typeof VIEWS);
    }, []);

    // Opening Verification shows the queue as it is now, not as it was at login.
    useEffect(() => {
        if (!isAuthenticated || view !== 'verification') return;
        let cancelled = false;
        fetchVerificationQueue()
            .then((rows) => { if (!cancelled) { setVerifyQueue(rows); setVerifyError(null); } })
            .catch((e) => { if (!cancelled) setVerifyError(e instanceof Error ? e.message : String(e)); });
        return () => { cancelled = true; };
    }, [isAuthenticated, view]);

    // The queues behind the nav counts: verification, reports, agents' drafts.
    useEffect(() => {
        if (!isAuthenticated) return;
        let cancelled = false;
        fetchVerificationQueue()
            .then((rows) => { if (!cancelled) setVerifyQueue(rows); })
            .catch((e) => { if (!cancelled) setVerifyError(e instanceof Error ? e.message : String(e)); });
        fetchReports("/api/admin/moderation")
            .then((rows) => { if (!cancelled) setReports(rows); })
            .catch((e) => { if (!cancelled) setReportsError(e instanceof Error ? e.message : String(e)); });
        fetchDrafts("/api/admin/artist-drafts")
            .then((rows) => { if (!cancelled) setDrafts(rows); })
            .catch((e) => { if (!cancelled) setDraftsError(e instanceof Error ? e.message : String(e)); });
        loadWaitingDrafts();
        fetchDrafts("/api/admin/artist-drafts?status=CLAIMED")
            .then((rows) => { if (!cancelled) setJoinedDrafts(rows); })
            .catch(() => { /* the list is a convenience */ });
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
            if (seq === loadSeq.current) {
                setApplications((data.rows || []).map(withStatus));
                setAutoPackage(data.autoPackage || null);
            }
        } catch (err) {
            console.error('Error loading applications:', err);
        } finally {
            if (!quiet) setLoading(false);
        }
    };

    // Swap in a row the server sent back (status normalised like every row).
    const mergeRow = (id: string, patch: Partial<Application>) =>
        setApplications(prev => prev.map(a => (a.id === id ? withStatus({ ...a, ...patch }) : a)));

    // Handlers finish seconds after the click: they read the list, tab and
    // layout as they are then, not as they were when clicked.
    const live = useRef({ list: [] as Row[], filter, isDesktop });

    // A row is done or gone: briefly mark the next row so the founder can
    // carry on. When it leaves the list, the open detail moves to that next
    // row (closes on a phone).
    const moveOn = (id: string, leaves: boolean) => {
        const { list, isDesktop: desktop } = live.current;
        const i = list.findIndex(a => a.id === id);
        const next = i >= 0 ? list[i + 1] : undefined;
        if (next) {
            setFlashId(next.id);
            setTimeout(() => setFlashId(f => (f === next.id ? null : f)), 2000);
        }
        if (leaves) setSelectedId(s => (s !== id ? s : desktop ? next?.id ?? null : null));
    };

    // After a status change: swap in the updated row, move on if it left
    // this tab, and refresh quietly in the background.
    const afterRowAction = (id: string, newStatus: string, row?: Application) => {
        const { filter: tab } = live.current;
        moveOn(id, tab !== 'all' && newStatus.toLowerCase() !== tab);
        if (row) mergeRow(id, row);
        loadApplications({ quiet: true });
    };

    // One row action at a time: a second click during a multi-second invite
    // would send a second code. The ref answers within the same tick; busyId
    // greys the buttons.
    const actionLock = useRef(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const locked = (fn: (a: Application) => Promise<void>) => async (a: Application) => {
        if (actionLock.current) return;
        actionLock.current = true;
        setBusyId(a.id);
        try { await fn(a); } finally { actionLock.current = false; setBusyId(null); }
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
            mergeRow(application.id, row);
        } catch (e) {
            alert(`Could not save the promoter type: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
            setSavingKindId(null);
        }
    };

    const handleApprove = locked(async (application: Application) => {
        const displayName = nameOf(application);
        if (!confirm(`Approve ${displayName}?`)) return;

        try {
            console.log('Approving application:', application.id);
            afterRowAction(application.id, 'APPROVED', await patchWaitlistRow(application.id, { status: 'APPROVED' }));
        } catch (err) {
            console.error('Error approving:', err);
            alert(`Failed to approve application: ${err}`);
        }
    });

    const handleRemoveRow = locked(async (application: Application) => {
        const displayName = nameOf(application);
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
            moveOn(application.id, true);
            setApplications(prev => prev.filter(a => a.id !== application.id));
            loadApplications({ quiet: true });
        } catch (err) {
            console.error('Remove row error:', err);
            alert(`Failed to remove row: ${err}`);
        }
    });

    const handleDeleteGdpr = locked(async (application: Application) => {
        const displayName = nameOf(application);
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
            moveOn(application.id, true);
            loadApplications({ quiet: true });
        } catch (err) {
            console.error('GDPR deletion error:', err);
            alert(`Deletion failed: ${err}`);
        }
    });

    // The manual send skips the backend's spacing rule, so a second click
    // would send the next step at once: the row lock keeps one in flight.
    const handleRemind = locked(async (application: Application) => {
        const n = (application.reminder_count ?? 0) + 1;
        if (!confirm(`Send reminder ${n}/3 to ${application.email}?`)) return;
        try {
            const res = await fetch(`/api/admin/waitlist/${application.id}/remind`, { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(REMIND_ERRORS[data?.code] || data?.error || `HTTP ${res.status}`);
            mergeRow(application.id, data);
            loadApplications({ quiet: true });
        } catch (err) {
            alert(`Reminder not sent: ${err instanceof Error ? err.message : err}`);
        }
    });

    const handleDecline = locked(async (application: Application) => {
        const displayName = nameOf(application);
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

            afterRowAction(application.id, 'DECLINED', row);
        } catch (err) {
            console.error('Error declining:', err);
            alert(`Failed to decline application: ${err}`);
        }
    });

    const handleSendInvitation = locked(async (application: Application) => {
        const displayName = nameOf(application);
        const terms = application.application_type === 'ADD_PROFILE'
            ? 'Adds a profile to their existing account.'
            : `Package: ${packageLabel(invitationPackages[application.id] || 'STANDARD', application)}\nAccess: ${accessText(application)}\n\n(Change these in the row's details.)`;
        if (!confirm(`Send invitation to ${displayName}?\n\n${terms}`)) return;

        try {
            // An ADD_PROFILE row whose account can't be matched to its own
            // email is either a stale row or a forged one. The backend refuses
            // the mismatch anyway, so this is about not letting it go out by
            // reflex — see addProfileAccountMatches.
            if (application.application_type === 'ADD_PROFILE'
                && !addProfileAccountMatches(application, accounts)) {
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
            const role = inviteRole(application);
            const existing = othersOnAccount(application, accounts)[0];
            if (roleOnAccount(application, role)) {
                if (!confirm(`⚠️ This account already has a ${role} profile, so this invitation will not create another one.\n\nSend anyway?`)) return;
            } else if (!application.existing_user_id && existing) {
                const proceed = confirm(
                    `⚠️ ${application.email} already has an account (${existing.status}, ${existing.role}).\n\n` +
                    `This will add a new ${role} profile to their existing account.\n\n` +
                    `Continue?`
                );
                if (!proceed) return;
            }

            // Profile-only is for brand-new accounts; an existing account keeps its access level.
            const accessLevel = keepsAccess(application) ? undefined : accessFor(application.id);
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
            const createdBody = await backendRes.json().catch(() => ({}));
            const created = createdBody?.invitation;
            // The backend made no profile (the account already holds this role):
            // the invitation still stands, so the row is saved as INVITED below.
            const noProfile = createdBody?.preCreated === null;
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
            let emailOk = false;
            if (application.application_type === 'ADD_PROFILE' && !noProfile) {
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
            } else if (application.application_type !== 'ADD_PROFILE') {
                // New user: send invitation email with code. AWAIT it and
                // surface the result (F8-01) — the invitation + code are already
                // saved in the backend, so a silent email failure would leave a
                // founding member with a code that never arrives and the admin
                // believing it sent. On failure, show the code to relay by hand.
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
            if (noProfile) {
                alert(`No new ${role} profile was made for ${application.email} (${noProfileReason(createdBody?.preCreateSkipped)}). The row is marked invited` +
                    (application.application_type === 'ADD_PROFILE' ? '; no email was sent.' : emailOk ? '; the invitation email went out.' : '.'));
            }
            afterRowAction(application.id, 'INVITED', row);
        } catch (err) {
            console.error('Error sending invitation:', err);
            const message = err instanceof Error ? err.message : String(err);
            alert(`❌ Failed to send invitation\n\n${message}\n\nThe waitlist row was NOT updated. Please retry.`);
        }
    });

    /**
     * Invite every APPROVED row in one go. Runs server-side in batches of
     * BULK_BATCH so each request stays short; the server re-checks each
     * row's status before sending, so re-running after an interruption is
     * safe (already-invited rows are skipped, not re-sent).
     */
    const handleInviteAll = async () => {
        if (actionLock.current) return;
        const allApproved = applications.filter(a => a.status === 'APPROVED');
        // Unverified ADD_PROFILE rows never go out in a batch — they need a
        // human look first, so they stay behind for the per-row button.
        const approved = allApproved.filter(
            a => a.application_type !== 'ADD_PROFILE' || addProfileAccountMatches(a, accounts)
        );
        const held = allApproved.length - approved.length;
        if (approved.length === 0) {
            if (held > 0) alert(`${held} approved row(s) are "Additional Profile — unverified account". Invite those one by one after checking them.`);
            return;
        }
        const packages = approved.reduce<Record<string, number>>((acc, a) => {
            const p = a.application_type === 'ADD_PROFILE' ? 'ADD PROFILE' : packageLabel(invitationPackages[a.id] || 'STANDARD', a);
            acc[p] = (acc[p] || 0) + 1;
            return acc;
        }, {});
        const breakdown = Object.entries(packages).map(([p, n]) => `${n} × ${p}`).join(', ');
        if (!confirm(
            `Send invitations to ALL ${approved.length} approved applicants?\n\n` +
            (held > 0 ? `${held} unverified "Additional Profile" row(s) are held back — invite those one by one.\n` : '') +
            `Packages: ${breakdown}\n` +
            `Access: ${approved.filter(a => a.application_type !== 'ADD_PROFILE' && fullAccess[a.id]).length} full now (friends), the rest profile-only until launch\n` +
            `(set a row's package in its details first if it should not be ${packageLabel('STANDARD')})\n\n` +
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
                        name: nameOf(a),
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

    const canRemind = (a: Application) =>
        envMode === 'production' && a.status === 'INVITED' && !!a.coupon_code
        && a.application_type !== 'ADD_PROFILE' && (a.reminder_count ?? 0) < 3;
    // An email that already has an account keeps its access level: the
    // invitation sends none (see handleSendInvitation).
    const keepsAccess = (a: Application) => !!a.existing_user_id || a.application_type === 'ADD_PROFILE' || othersOnAccount(a, accounts).length > 0;
    // The account behind this email already holds a profile in this role (an
    // invited or signed-up row): the backend then adds no second one.
    const roleOnAccount = (a: Application, role: string) => othersOnAccount(a, accounts).some(o => inviteRole(o) === role);
    const accessText = (a: Application, short = false) => (keepsAccess(a) ? (short ? 'keeps access' : 'keeps their current access') : fullAccess[a.id] ? (short ? 'full access' : 'full now (friend)') : (short ? 'profile only' : 'profile only until launch'));
    // The promoter type (or a Venue's radio tick) is set on approved rows, before the invitation goes out.
    const kindEditable = (a: Application) => (a.role === 'Promoter' || a.role === 'Venue') && a.status === 'APPROVED';

    // One main action per row; everything else sits in the "⋯" menu or the detail.
    // panelLabel spells it out in the detail.
    const primaryAction = (a: Application): { label: string; panelLabel: string; run: () => void; disabled?: boolean; quiet?: boolean } | null => {
        // Nothing else goes out while a row action or Invite all is sending.
        // A promoter type still saving would be read stale by the invite.
        const busy = busyId !== null || !!bulk?.running || savingKindId !== null;
        const sending = busyId === a.id;
        if (a.status === 'PENDING') return { label: 'Approve', panelLabel: 'Approve', run: () => handleApprove(a), disabled: busy };
        if (a.status === 'APPROVED') return { label: sending ? 'Sending…' : 'Invite', panelLabel: sending ? 'Sending…' : 'Send invitation', run: () => handleSendInvitation(a), disabled: busy };
        if (canRemind(a)) return { label: 'Remind', panelLabel: 'Send reminder', run: () => handleRemind(a), disabled: busy, quiet: true };
        return null;
    };


    // Role, campaign and search: everything but the status tab, so the tab
    // counts follow them too. Typing in search filters a beat behind.
    const query = useDeferredValue(searchQuery).toLowerCase();
    const inTabs = useMemo(() => applications.filter(app =>
        // A radio station ticked on a Venue row joins as a Promoter: it shows under both.
        (roleFilter === 'all' || app.role?.toLowerCase() === roleFilter || inviteRole(app).toLowerCase() === roleFilter)
        // I3: campaign source / campaign, composed with the rest
        && matchesAttribution(app.attribution, sourceFilter, campaignFilter)
        && (!query || [app.profile_name, app.first_name, app.last_name, app.email, app.role, app.city, isRadio(app) ? 'radio station' : null]
            .some(v => v?.toLowerCase().includes(query)))
    ), [applications, roleFilter, sourceFilter, campaignFilter, query]);
    const filteredApplications = useMemo(
        () => (filter === 'all' ? inTabs : inTabs.filter(app => app.status.toLowerCase() === filter)),
        [inTabs, filter],
    );
    // Artists an agent added wait for review like a pending application, so
    // they sit in the same list under the same filters. They carry no campaign,
    // so a source or campaign filter hides them.
    // Approved ones waiting for the artist sit with the invited rows, accepted
    // ones with the signed-up rows.
    const draftsInTabs = useMemo(() => {
        const matches = (d: ArtistDraft) => {
            if (roleFilter !== 'all' && roleFilter !== 'artist') return false;
            if (sourceFilter !== 'all' || campaignFilter !== 'all') return false;
            if (!query) return true;
            return [d.profile.name, d.contact?.firstName, d.contact?.lastName, d.contact?.email, d.profile.city, d.createdBy?.name, d.createdBy?.agencyName, 'artist']
                .some((v) => v?.toLowerCase().includes(query));
        };
        return { review: (drafts || []).filter(matches), waiting: waitingDrafts.filter(matches), joined: joinedDrafts.filter(matches) };
    }, [drafts, waitingDrafts, joinedDrafts, roleFilter, sourceFilter, campaignFilter, query]);
    // Each sits in the list with the applications of its tab, by date: in
    // review under Pending, approved under Invited, accepted under Signed up.
    const listRows = useMemo(() => {
        const tab = (stage: DraftStage, status: string) => (filter === 'all' || filter === status
            ? draftsInTabs[stage].map((d): Row => ({ kind: 'draft', id: `draft:${d.profile.id}`, stage, draft: d, at: draftDate(d) }))
            : []);
        const rows: Row[] = [
            ...tab('review', 'pending'), ...tab('waiting', 'invited'), ...tab('joined', 'signed_up'),
            ...filteredApplications.map((app): Row => ({ kind: 'app', id: app.id, app, at: app.created_at })),
        ];
        // Stable: applications keep the server's order among themselves.
        return rows.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
    }, [draftsInTabs, filteredApplications, filter]);
    // The rows on screen, for moveOn: the next one may be an artist an agent added.
    live.current = { list: listRows, filter, isDesktop };
    const selectedDraft = listRows.find((r): r is DraftRow => r.kind === 'draft' && r.id === selectedId);
    // Only a row in the list on screen: a tab or filter that hides it hides the detail.
    const selected = filteredApplications.find(a => a.id === selectedId);

    // The sheet (below lg) and the phone menu cover the page: the page
    // behind stays still and focus moves into them.
    const sheetRef = useRef<HTMLDivElement>(null);
    const phoneMenuRef = useRef<HTMLDivElement>(null);
    const sheetOpen = !!(selected || selectedDraft) && view === 'applications' && !isWide;
    useEffect(() => {
        if (!sheetOpen && !phoneMenu) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, [sheetOpen, phoneMenu]);
    useEffect(() => {
        if (phoneMenu) phoneMenuRef.current?.focus();
        else if (sheetOpen) sheetRef.current?.focus();
    }, [sheetOpen, phoneMenu, selectedId]);


    // I1: derived from the loaded rows, so new campaigns appear on their own.
    const sourceOptions = useMemo(() => distinctSources(applications), [applications]);
    const campaignOptions = useMemo(() => distinctCampaigns(applications), [applications]);
    const accounts = useMemo(() => accountRows(applications), [applications]);

    // Status counts over every row (header, sidebar, Invite all) and over the
    // filtered rows (tabs), one pass each.
    const stats = useMemo(() => {
        const byStatus: Record<string, number> = {};
        for (const a of applications) byStatus[a.status] = (byStatus[a.status] || 0) + 1;
        return { total: applications.length, pending: byStatus.PENDING || 0, approved: byStatus.APPROVED || 0 };
    }, [applications]);
    const tabCounts = useMemo(() => {
        const counts: Record<string, number> = {
            all: inTabs.length + draftsInTabs.review.length + draftsInTabs.waiting.length + draftsInTabs.joined.length,
            pending: draftsInTabs.review.length,
            invited: draftsInTabs.waiting.length,
            signed_up: draftsInTabs.joined.length,
        };
        for (const a of inTabs) { const k = a.status.toLowerCase(); counts[k] = (counts[k] || 0) + 1; }
        return counts;
    }, [inTabs, draftsInTabs]);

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
    // Desktop: sidebar, list, and the selected row's detail beside it.
    // Phone: top view switcher, bottom tabs, detail as a full-screen sheet.
    const pendingTotal = stats.pending + (drafts?.length ?? 0);

    const viewBadge = (v: keyof typeof VIEWS) => {
        if (v === 'applications' && pendingTotal > 0) return <span className="text-xs text-white/40" style={BODY}>{pendingTotal}</span>;
        if (v === 'moderation' && openReports > 0) return <span className="h-2 w-2 rounded-full bg-infrared" aria-label={`${openReports} open reports`} />;
        // Profiles waiting for a decision: a crimson count, so it reads as a to-do.
        if (v === 'verification' && verifyPendingCount > 0) return (
            <span className="min-w-5 rounded-full bg-infrared px-1.5 text-center text-xs font-semibold leading-5 text-white" style={BODY} aria-label={`${verifyPendingCount} waiting for verification`}>
                {verifyPendingCount}
            </span>
        );
        return null;
    };

    const navItem = (v: keyof typeof VIEWS) => (
        <button
            key={v}
            onClick={() => selectView(v)}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm uppercase tracking-wider transition-colors ${view === v ? 'bg-white/[0.07] text-white' : 'text-white/55 hover:text-white'}`}
            style={HEAD}
        >
            {VIEWS[v]}
            {viewBadge(v)}
        </button>
    );

    const navFooter = (
        <>
            <AdminPushToggle />
            <button onClick={handleLogout} className="text-xs uppercase tracking-wider text-white/40 hover:text-white" style={HEAD}>Log out</button>
        </>
    );

    const roleDot = (role: string) => (
        <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ backgroundColor: roleColor(role) }} />
    );

    // Promoter type (or "Radio station" on a Venue row) as a quiet tag.
    const kindLabel = (app: Application) => (isRadio(app) ? 'Radio station' : app.role === 'Promoter' ? PROMOTER_KIND_LABELS[app.promoter_kind || ''] : undefined);

    const addProfileTag = (app: Application) => app.application_type === 'ADD_PROFILE' && (
        addProfileAccountMatches(app, accounts) ? (
            <span className={`${TAG} border-white/15 text-white/50`}>Additional profile</span>
        ) : (
            <span
                className={`${TAG} border-red-500/40 text-red-400`}
                title="This row asks for a profile on an existing account, but no account for this email was found in the waitlist. Verify before inviting — the backend will refuse a mismatch."
            >
                Additional profile · unverified
            </span>
        )
    );

    const offerTag = (app: Application) => {
        const offers = app.external_offers;
        if (!offers?.length) return null;
        const [first] = offers;
        const when = calendarDay(first.date);
        return (
            <span
                className={`${TAG} border-infrared/40 text-infrared`}
                title="Approving this application delivers the waiting booking offer to the artist's Bookings"
            >
                Offer waiting · {first.from} · {when}{offers.length > 1 ? ` · +${offers.length - 1}` : ''}
            </span>
        );
    };

    const extraTags = (app: Application) => {
        const kind = kindLabel(app);
        return (
            <>
                {kind && <span className={`${TAG} border-white/15 text-white/50`}>{kind}</span>}
                {addProfileTag(app)}
                {offerTag(app)}
            </>
        );
    };

    const statusCell = (app: Application) => {
        const st = app.status;
        return (
            <div className="text-sm">
                <span className={st === 'PENDING' ? 'text-white' : 'text-white/55'}>
                    {st === 'PENDING' && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-infrared align-middle" />}
                    {STATUS_LABELS[st] || st}
                </span>
                {st === 'INVITED' && !!app.reminder_count && <div className="text-xs text-white/35">Reminded {app.reminder_count}/3</div>}
                {st === 'APPROVED' && app.application_type !== 'ADD_PROFILE' && (
                    <div className="text-xs text-white/35">{packageLabel(invitationPackages[app.id] || 'STANDARD', app)} · {accessText(app, true)}</div>
                )}
            </div>
        );
    };

    const avatar = (app: Application, big = false) => (
        <div className={`grid flex-none place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/60 ${big ? 'h-12 w-12 text-lg' : 'h-8 w-8 text-xs'}`} style={HEAD}>
            {initials(nameOf(app))}
        </div>
    );

    const primaryButton = (app: Application, size: 'row' | 'panel' = 'row') => {
        const action = primaryAction(app);
        if (!action) return null;
        return (
            <button
                onClick={(e) => { e.stopPropagation(); action.run(); }}
                disabled={action.disabled}
                className={`whitespace-nowrap rounded-lg text-sm uppercase tracking-wider transition-colors disabled:opacity-50 ${size === 'row' ? 'h-8 px-3.5' : 'h-10 w-full px-4'} ${action.quiet ? 'border border-white/15 text-white/80 hover:bg-white/5' : 'bg-infrared text-white hover:bg-infrared/90'}`}
                style={HEAD}
            >
                {size === 'panel' ? action.panelLabel : action.label}
            </button>
        );
    };

    // The clipboard needs https: say whether it worked.
    const copyEmail = (email: string) => {
        if (!navigator.clipboard) { showToast(`Could not copy: ${email}`); return; }
        navigator.clipboard.writeText(email).then(() => showToast('Email copied'), () => showToast(`Could not copy: ${email}`));
    };

    const rowMenu = (app: Application) => {
        const open = menuId === app.id;
        const item = 'block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/[0.06]';
        const act = (fn: () => void) => () => { setMenu(null); fn(); };
        return (
            <div
                className="relative"
                data-row-menu
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setMenu(null); }}
            >
                <button
                    onClick={(e) => {
                        setMenu(open ? null : { id: app.id, up: e.currentTarget.getBoundingClientRect().bottom + 280 > window.innerHeight });
                    }}
                    aria-label="More actions"
                    aria-expanded={open}
                    className={`grid h-8 w-8 place-items-center rounded-lg border text-white/60 hover:text-white ${open ? 'border-white/15 bg-white/[0.07] text-white' : 'border-transparent'}`}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                </button>
                {open && (
                    <div className={`absolute right-0 z-50 w-56 rounded-xl ${menu?.up ? 'bottom-10' : 'top-10'} border border-white/15 bg-[#1b1b21] p-1.5 shadow-2xl shadow-black/60`}>
                        <button className={item} onClick={act(() => setSelectedId(app.id))}>Details</button>
                        {app.status === 'PENDING' && <button className={item} onClick={act(() => handleDecline(app))}>Decline…</button>}
                        {kindEditable(app) && <button className={item} onClick={act(() => setSelectedId(app.id))}>{app.role === 'Venue' ? 'Radio station…' : 'Set promoter type…'}</button>}
                        <button className={item} onClick={act(() => copyEmail(app.email))}>Copy email</button>
                        <div className="mx-1 my-1.5 border-t border-white/10" />
                        <button className={`${item} flex justify-between`} onClick={act(() => handleRemoveRow(app))}>Remove row <span className="text-xs text-white/35">not GDPR</span></button>
                        <button className={`${item} text-red-400`} onClick={act(() => handleDeleteGdpr(app))}>Delete account (GDPR)…</button>
                    </div>
                )}
            </div>
        );
    };

    const control = 'h-10 appearance-none rounded-lg border border-white/10 px-3 text-sm focus:border-white/30 focus:outline-none';
    const fieldClass = `${control} w-full bg-black text-white`;
    const selectClass = `${control} bg-white/[0.04] text-white/70`;

    const kindEditor = (app: Application) => {
        if (!kindEditable(app)) return null;
        if (app.role === 'Promoter') return (
            <select
                aria-label="Promoter type"
                value={app.promoter_kind || ''}
                disabled={savingKindId === app.id || busyId !== null || !!bulk?.running}
                onChange={(e) => handlePromoterKind(app, e.target.value || null)}
                className={fieldClass}
            >
                <option value="" className="bg-black">Promoter type: not set</option>
                {Object.entries(PROMOTER_KIND_LABELS).map(([k, label]) => (
                    <option key={k} value={k} className="bg-black">{`Promoter type: ${label}`}</option>
                ))}
            </select>
        );
        return (
            <>
            {roleOnAccount(app, 'Promoter') && (
                <p className="text-sm text-white/55">Their account seems to have a Promoter profile already: as a radio station no new profile would be added.</p>
            )}
            <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70" title="Joins as a Promoter of kind radio station">
                <input
                    type="checkbox"
                    checked={isRadio(app)}
                    disabled={savingKindId === app.id || busyId !== null || !!bulk?.running}
                    onChange={(e) => handlePromoterKind(app, e.target.checked ? 'RADIO' : null)}
                />
                Radio station (joins as a Promoter)
            </label>
            </>
        );
    };

    const nextStep = (app: Application) => {
        const st = app.status;
        if (st === 'PENDING') return box('Next step: decision', (
            <div className="flex gap-2">
                <div className="flex-1">{primaryButton(app, 'panel')}</div>
                <button onClick={() => handleDecline(app)} disabled={busyId !== null} className="h-10 flex-1 rounded-lg border border-white/15 text-sm uppercase tracking-wider text-white/80 hover:bg-white/5 disabled:opacity-50" style={HEAD}>Decline</button>
            </div>
        ));
        if (st === 'APPROVED') return box('Next step: invitation', (
            <div className="space-y-3">
                {app.application_type === 'ADD_PROFILE' ? (
                    <p className="text-sm text-white/55">Adds a {inviteRole(app)} profile to their existing account (no code).</p>
                ) : (
                    <>
                        <label className="block">
                        <span className="mb-1 block text-xs text-white/40">Package</span>
                        <select
                            aria-label="Invitation package"
                            value={invitationPackages[app.id] || 'STANDARD'}
                            onChange={(e) => setInvitationPackages(prev => ({ ...prev, [app.id]: e.target.value }))}
                            className={fieldClass}
                        >
                            {Object.keys(PACKAGE_LABELS).map((k) => (
                                <option key={k} value={k} className="bg-black">{packageLabel(k, app)}</option>
                            ))}
                        </select>
                        </label>
                        {keepsAccess(app) ? (
                            <p className="text-sm text-white/55">This email already has an account: it keeps its current access.</p>
                        ) : (
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70" title="Unticked: profile, verification and public page now; the app opens at launch">
                            <input
                                type="checkbox"
                                checked={!!fullAccess[app.id]}
                                onChange={(e) => setFullAccess(prev => ({ ...prev, [app.id]: e.target.checked }))}
                            />
                            Full access now (friend)
                        </label>
                        )}
                    </>
                )}
                {kindEditor(app)}
                {primaryButton(app, 'panel')}
            </div>
        ));
        if (st === 'INVITED') return box('Invitation sent', (
            <div className="space-y-1.5 text-sm">
                {app.coupon_code && <div className="font-mono text-white">{app.coupon_code}</div>}
                <div className="text-white/50">Sent {app.invited_at ? new Date(app.invited_at).toLocaleString() : 'N/A'}</div>
                {!!app.reminder_count && (
                    <div className="text-white/50">
                        Reminded {app.reminder_count}/3{app.last_reminder_at ? ` · ${new Date(app.last_reminder_at).toLocaleDateString()}` : ''}
                    </div>
                )}
                {canRemind(app) && <div className="pt-2">{primaryButton(app, 'panel')}</div>}
            </div>
        ));
        if (st === 'SIGNED_UP') return box('Status', <p className="text-sm text-white/70">Signed up: active member</p>);
        return box('Status', <p className="text-sm text-white/70">{STATUS_LABELS[st] || st}</p>);
    };

    const links = (app: Application) => {
        const out: [string, string][] = [];
        if (app.instagram?.trim()) out.push(['Instagram', instagramUrl(app.instagram)]);
        if (app.resident_advisor?.trim()) out.push(['Resident Advisor', profileUrl(app.resident_advisor, /ra\.co|residentadvisor\.net/i, raProfileUrl)]);
        if (app.soundcloud?.trim()) out.push(['SoundCloud', profileUrl(app.soundcloud, /soundcloud\.com/i, h => `https://soundcloud.com/${h}`)]);
        if (app.website?.trim()) out.push(['Website', withHttp(app.website)]);
        if (app.linkedin?.trim()) out.push(['LinkedIn', profileUrl(app.linkedin, /linkedin\.com/i, h => `https://www.linkedin.com/in/${h}`)]);
        return out;
    };

    const detail = (app: Application) => {
        const kind = kindLabel(app);
        const rows: [string, React.ReactNode][] = [
            ['Legal name', `${app.first_name} ${app.last_name}`],
            ['Email', <a key="e" href={`mailto:${app.email}`} className="hover:underline">{app.email}</a>],
            ['Phone', app.phone_number],
            ['City', [app.city, app.country].filter(Boolean).join(', ')],
            ['Genres', app.genres],
            ['Agency', app.agency_name],
            ['Capacity', isRadio(app) ? null : app.venue_capacity],
            ['Language', languageName(app.language)],
        ];
        const linkList = links(app);
        return (
            <>
                <div className="mb-4 flex items-start gap-3">
                    {avatar(app, true)}
                    <div className="min-w-0 flex-1">
                        <h2 className="break-words text-2xl font-bold uppercase leading-tight tracking-wide" style={HEAD}>{nameOf(app)}</h2>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-white/60">
                            <span className={`${CHIP} inline-flex items-center gap-1.5`}>{roleDot(app.role)}{app.role}</span>
                            {kind && <span className={CHIP}>{kind}</span>}
                            <span className={CHIP}>{STATUS_LABELS[app.status] || app.status}</span>
                            <span className={CHIP} title={[mediumLabel(app.attribution), referrerLabel(app.attribution)].filter(Boolean).join(' · ') || undefined}>
                                {sourceText(app)}
                            </span>
                        </div>
                        {app.application_type === 'ADD_PROFILE' && <div className="mt-1.5 flex flex-wrap gap-1.5">{addProfileTag(app)}</div>}
                    </div>
                    <button onClick={() => setSelectedId(null)} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-lg text-white/40 hover:text-white">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                </div>
                {nextStep(app)}
                {box('Applicant', (
                    <dl className="grid grid-cols-[104px_1fr] gap-x-3 gap-y-1.5 text-sm">
                        {rows.filter(([, v]) => v).map(([k, v]) => (
                            <div key={k} className="contents"><dt className="text-white/40">{k}</dt><dd className="break-words text-white">{v}</dd></div>
                        ))}
                    </dl>
                ))}
                {linkList.length > 0 && box('Links', (
                    <div className="flex flex-wrap gap-1.5">
                        {linkList.map(([label, href]) => (
                            <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="rounded-md border border-white/15 px-2.5 py-1 text-xs text-white hover:bg-white/5">{label} ↗</a>
                        ))}
                    </div>
                ))}
                {box('History', (
                    <div className="space-y-1 text-sm text-white/55">
                        <div><span className="text-white">Applied</span> · {new Date(app.created_at).toLocaleString()}{campaignDetail(app.attribution) ? ` · ${campaignDetail(app.attribution)}` : ''}</div>
                        {app.invited_at && <div><span className="text-white">Invited</span> · {new Date(app.invited_at).toLocaleString()}</div>}
                    </div>
                ))}
                <div className="flex justify-between px-0.5 pt-1 text-xs">
                    <button onClick={() => handleRemoveRow(app)} className="text-white/40 hover:text-white/70" title="Remove this waitlist row only (not a GDPR action)">Remove row</button>
                    <button onClick={() => handleDeleteGdpr(app)} className="text-red-400 hover:text-red-300" title="Permanently delete this user and all related data (GDPR Article 17)">Delete account (GDPR)</button>
                </div>
            </>
        );
    };



    // Artists an agent added: the same row as an application, with a badge.
    const agentColor = roleColor('AGENT');
    const addedByTag = <span className={TAG} style={{ borderColor: `${agentColor}66`, color: agentColor }}>Added by agent</span>;
    const draftBy = (d: ArtistDraft) => d.createdBy?.agencyName || d.createdBy?.name || 'an agent';
    const draftContactName = (d: ArtistDraft) => [d.contact?.firstName, d.contact?.lastName].filter(Boolean).join(' ');
    const draftStatus = (row: DraftRow) => (
        <div className="text-sm">
            <span className={row.stage === 'review' ? 'text-white' : 'text-white/55'}>
                {row.stage === 'review' && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-infrared align-middle" />}
                {DRAFT_STAGE_LABEL[row.stage]}
            </span>
            {row.stage === 'joined' && row.draft.claimedAt && <div className="text-xs text-white/35">joined {timeAgo(row.draft.claimedAt)}</div>}
        </div>
    );
    const draftRow = (row: DraftRow) => {
        const d = row.draft;
        const on = selectedId === row.id;
        return (
            <tr
                key={row.id}
                tabIndex={0}
                aria-selected={on}
                onClick={() => setSelectedId(row.id)}
                onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedId(row.id); }
                }}
                className={`cursor-pointer transition-colors duration-500 ${on ? 'bg-infrared/[0.07]' : 'hover:bg-white/[0.03]'}`}
            >
                <td className={`${TD} ${on ? 'shadow-[inset_2px_0_0_#FF3366]' : ''}`}>
                    <div className="flex min-w-0 max-w-[240px] items-center gap-2.5">
                        <DraftAvatar draft={d} />
                        <div className="min-w-0">
                            <div className="truncate font-semibold">{d.profile.name}</div>
                            <div className="truncate text-xs text-white/40">{draftContactName(d)}</div>
                        </div>
                    </div>
                </td>
                <td className={TD}>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm text-white/65">{roleDot('Artist')}Artist{addedByTag}</div>
                </td>
                <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 2xl:table-cell`}>{d.profile.city}{d.profile.country ? `, ${d.profile.country}` : ''}</td>
                <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 lg:table-cell`}>
                    {timeAgo(d.createdAt)}
                    <div className="text-xs text-white/35">by {draftBy(d)}</div>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{draftStatus(row)}</td>
                <td className="border-b border-white/[0.08] py-2.5 pl-2.5" />
            </tr>
        );
    };
    const draftRowPhone = (row: DraftRow) => {
        const d = row.draft;
        return (
            <div key={row.id} onClick={() => setSelectedId(row.id)} className="flex items-center gap-3 border-b border-white/[0.08] py-3">
                <DraftAvatar draft={d} />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                        {roleDot('Artist')}
                        <span className="truncate font-semibold">{d.profile.name}</span>
                    </div>
                    <div className="truncate text-xs text-white/40">
                        {['Artist', filter === 'all' ? DRAFT_STAGE_LABEL[row.stage] : null, `by ${draftBy(d)}`, timeAgo(row.at)].filter(Boolean).join(' · ')}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">{addedByTag}</div>
                </div>
            </div>
        );
    };
    const draftDetail = (row: DraftRow) => (
        <>
            <div className="mb-4 flex items-start gap-3">
                <DraftAvatar draft={row.draft} big />
                <div className="min-w-0 flex-1">
                    <h2 className="break-words text-2xl font-bold uppercase leading-tight tracking-wide" style={HEAD}>{row.draft.profile.name}</h2>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-white/60">
                        <span className={`${CHIP} inline-flex items-center gap-1.5`}>{roleDot('Artist')}Artist</span>
                        <span className={CHIP}>{DRAFT_STAGE_LABEL[row.stage]}</span>
                        {addedByTag}
                    </div>
                </div>
                <button onClick={() => setSelectedId(null)} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-lg text-white/40 hover:text-white">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
            </div>
            <DraftDetail
                draft={row.draft}
                stage={row.stage}
                endpoint="/api/admin/artist-drafts"
                // Both lists at once: an approved draft moves from review to
                // waiting, so its row (and this panel) stays on the All tab.
                onChange={async (next) => {
                    const waiting = await fetchDrafts("/api/admin/artist-drafts?status=PENDING").catch(() => null);
                    setDrafts(next);
                    if (waiting) setWaitingDrafts(waiting);
                }}
                onNotice={(text) => showToast(text, 8000)}
            />
        </>
    );

    return (
        <div className="min-h-screen bg-[#0a0a0c] text-white md:flex" style={BODY}>
            {/* Desktop sidebar */}
            <aside className="sticky top-0 hidden h-screen w-52 flex-none flex-col gap-0.5 border-r border-white/[0.08] px-3 py-5 md:flex">
                <div className="mb-5 px-3">
                    <Image src="/tora_logo_v2.png" alt="TORA" width={96} height={32} />
                    <div className="mt-1 text-[11px] uppercase tracking-widest text-white/35" style={HEAD}>Admin{envMode !== 'production' ? ' · test data' : ''}</div>
                </div>
                {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(navItem)}
                <div className="mt-auto flex flex-col items-start gap-3 px-3">{navFooter}</div>
            </aside>

            <div className="flex min-w-0 flex-1">
                <main className="min-w-0 flex-1 px-4 pb-28 md:px-7 md:pb-10 md:pt-6">
                    {/* Phone top bar */}
                    <div className="sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-3 bg-[#0a0a0c]/95 px-4 pb-2 pt-3 backdrop-blur md:hidden">
                        <Image src="/tora_logo_v2.png" alt="TORA" width={72} height={24} />
                        <button onClick={() => setPhoneMenu(true)} className="ml-auto flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm uppercase tracking-wider" style={HEAD}>
                            {VIEWS[view]}
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M6 9l6 6 6-6z" /></svg>
                        </button>
                    </div>

                    {view === 'recap' && <RecapView applications={applications} />}
                    {insightsOpened && <div hidden={view !== 'insights'}><InsightsView /></div>}
                    {view === 'organisations' && <OrganisationsView />}
                    {view === 'referrals' && <ReferralRewardsView />}
                    {view === 'publicPages' && <PublicPagesView isDesktop={isDesktop} />}
                    {view === 'verification' && <VerificationView queue={verifyQueue} onChange={setVerifyQueue} loadError={verifyError} isDesktop={isDesktop} />}
                    {view === 'moderation' && <ModerationView endpoint="/api/admin/moderation" reports={reports} onChange={setReports} loadError={reportsError} />}

                    {view === 'applications' && (<>
                        <div className="mb-4 hidden items-baseline gap-3 md:flex">
                            <h1 className="text-[26px] font-bold uppercase tracking-wider" style={HEAD}>Applications</h1>
                            <span className="text-sm text-white/35">{stats.total} total · {pendingTotal} waiting for you</span>
                        </div>

                        {/* Status tabs with counts. overflow-y-hidden: overflow-x-auto alone makes the
                            row scroll vertically too (the tabs' -mb-px pokes 1px out), so it wobbled on phones. */}
                        <div className="-mx-4 mb-3.5 flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-white/[0.08] px-4 md:mx-0 md:px-0" style={{ scrollbarWidth: 'none' }}>
                            {FILTERS.map(f => (
                                <button
                                    key={f}
                                    onClick={() => setFilter(f)}
                                    className={`-mb-px whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm uppercase tracking-wider md:px-3 ${filter === f ? 'border-infrared text-white' : 'border-transparent text-white/50 hover:text-white'}`}
                                    style={HEAD}
                                >
                                    {filterLabel(f)}
                                    <span className={`ml-1.5 text-xs ${filter === f ? 'text-white' : 'text-white/35'}`} style={BODY}>{tabCounts[f] || 0}</span>
                                </button>
                            ))}
                        </div>

                        {/* Search + filters */}
                        <div className="mb-3.5 flex flex-col gap-2 md:flex-row">
                            <input
                                type="search"
                                placeholder="Search name, email, role, city"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="h-10 w-full min-w-0 rounded-lg md:flex-1 border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder-white/35 focus:border-white/30 focus:outline-none"
                            />
                            <div className="flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain">
                                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role" className={selectClass}>
                                    <option value="all" className="bg-black">All roles</option>
                                    {['Artist', 'Agent', 'Promoter', 'Venue'].map(r => <option key={r} value={r.toLowerCase()} className="bg-black">{r}</option>)}
                                </select>
                                <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} aria-label="Filter by campaign source" className={selectClass}>
                                    <option value="all" className="bg-black">All sources</option>
                                    {sourceOptions.map((sopt) => (
                                        <option key={sopt} value={sopt} className="bg-black">{sopt === DIRECT ? 'Direct' : sopt}</option>
                                    ))}
                                </select>
                                <select value={campaignFilter} onChange={(e) => setCampaignFilter(e.target.value)} aria-label="Filter by campaign" className={selectClass}>
                                    <option value="all" className="bg-black">All campaigns</option>
                                    {campaignOptions.map((copt) => <option key={copt} value={copt} className="bg-black">{copt}</option>)}
                                </select>
                            </div>
                        </div>

                        {/* Invite all approved: on the Approved and All tabs, and while a run is on screen */}
                        {(((filter === 'approved' || filter === 'all') && stats.approved > 0) || bulk) && (
                            <div className="mb-3.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                                    <div className="flex-1 text-sm text-white/55">
                                        <span className="font-semibold text-white">{stats.approved} approved</span> ready for their invitation, across all roles and campaigns.
                                        <span className="block text-xs text-white/35">Ignores the filters above. One email per second with each row&apos;s package; already-invited rows are skipped, so it is safe to re-run.</span>
                                    </div>
                                    <button
                                        onClick={handleInviteAll}
                                        disabled={!!bulk?.running || busyId !== null || stats.approved === 0}
                                        className="h-9 whitespace-nowrap rounded-lg bg-infrared px-4 text-sm uppercase tracking-wider text-white disabled:cursor-not-allowed disabled:opacity-40"
                                        style={HEAD}
                                    >
                                        {bulk?.running ? `Sending ${bulk.results.length} / ${bulk.total}…` : 'Invite all'}
                                    </button>
                                </div>

                                {bulk && (() => {
                                    const tally: Partial<Record<BulkResult['status'], number>> = {};
                                    for (const r of bulk.results) tally[r.status] = (tally[r.status] || 0) + 1;
                                    const count = (s: BulkResult['status']) => tally[s] || 0;
                                    const problems = bulk.results.filter(r => r.status !== 'invited' && r.status !== 'skipped');
                                    const pct = bulk.total ? Math.round((bulk.results.length / bulk.total) * 100) : 0;
                                    return (
                                        <div className="mt-3">
                                            <div className="h-1 overflow-hidden rounded bg-white/10">
                                                <div className="h-full bg-infrared transition-all" style={{ width: `${pct}%` }} />
                                            </div>
                                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/55">
                                                <span>{bulk.results.length} / {bulk.total} processed</span>
                                                <span className="text-white">{count('invited')} sent</span>
                                                {count('skipped') > 0 && <span>{count('skipped')} skipped (already handled)</span>}
                                                {count('invited_email_failed') > 0 && <span className="text-white">{count('invited_email_failed')} invited but email failed</span>}
                                                {count('invited_no_profile') > 0 && <span className="text-white">{count('invited_no_profile')} invited, no new profile made</span>}
                                                {count('failed') > 0 && <span className="text-red-400">{count('failed')} failed</span>}
                                                {!bulk.running && <button onClick={() => setBulk(null)} className="underline hover:text-white">dismiss</button>}
                                            </div>
                                            {problems.length > 0 && (
                                                <div className="mt-3 max-h-48 divide-y divide-white/5 overflow-y-auto rounded border border-white/10 text-xs">
                                                    {problems.map(r => (
                                                        <div key={r.id} className="flex flex-col gap-1 px-3 py-2 md:flex-row md:items-center md:gap-3">
                                                            <span className={r.status === 'failed' ? 'text-red-400' : 'text-white'}>{r.status === 'failed' ? 'FAILED' : r.status === 'invited_no_profile' ? 'NO NEW PROFILE' : 'EMAIL FAILED'}</span>
                                                            <span className="text-white">{r.name}</span>
                                                            <span className="text-white/50">{r.email}</span>
                                                            {r.code && <span className="font-mono text-white/70">{r.code}</span>}
                                                            <span className="text-white/40 md:ml-auto">{r.error}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            {!bulk.running && problems.length > 0 && (
                                                <div className="mt-2 text-xs text-white/40">
                                                    &ldquo;Email failed&rdquo; rows are INVITED with the code shown; relay it by hand. &ldquo;Failed&rdquo; rows are still APPROVED; press the button again to retry just those.
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        )}

                        {draftsError && <p className="mb-3 text-sm text-red-400">Could not load the artists added by agents: {draftsError}</p>}

                        {loading ? (
                            <div className="py-12"><TORALoader size={48} label="Loading applications..." /></div>
                        ) : listRows.length === 0 ? (
                            <div className="py-12 text-center text-white/50">No applications found</div>
                        ) : (
                            <>
                                {isDesktop ? (
                                <div className="overflow-x-auto">
                                <table className="w-full border-collapse">
                                    <thead>
                                        <tr className="text-left text-[11px] uppercase tracking-widest text-white/35">
                                            <th className={TH}>Applicant</th>
                                            <th className={TH}>Role</th>
                                            <th className={`${TH} hidden 2xl:table-cell`}>City</th>
                                            <th className={`${TH} hidden lg:table-cell`}>Applied</th>
                                            <th className={TH}>Status</th>
                                            <th className="border-b border-white/[0.08] pb-2" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {listRows.map((row) => {
                                            if (row.kind === 'draft') return draftRow(row);
                                            const { app } = row;
                                            const on = selectedId === app.id;
                                            return (
                                                <tr
                                                    key={app.id}
                                                    tabIndex={0}
                                                    aria-selected={on}
                                                    onClick={() => setSelectedId(app.id)}
                                                    onKeyDown={(e) => {
                                                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedId(app.id); }
                                                    }}
                                                    className={`cursor-pointer transition-colors duration-500 ${on || flashId === app.id ? 'bg-infrared/[0.07]' : 'hover:bg-white/[0.03]'}`}
                                                >
                                                    <td className={`${TD} ${on ? 'shadow-[inset_2px_0_0_#FF3366]' : ''}`}>
                                                        <div className="flex min-w-0 max-w-[240px] items-center gap-2.5">
                                                            {avatar(app)}
                                                            <div className="min-w-0">
                                                                <div className="truncate font-semibold">{nameOf(app)}</div>
                                                                <div className="truncate text-xs text-white/40">{app.first_name} {app.last_name}</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className={TD}>
                                                        <div className="flex flex-wrap items-center gap-1.5 text-sm text-white/65">
                                                            {roleDot(app.role)}{app.role}{extraTags(app)}
                                                        </div>
                                                    </td>
                                                    <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 2xl:table-cell`}>{app.city}{app.country ? `, ${app.country}` : ''}</td>
                                                    <td className={`${TD} hidden whitespace-nowrap text-sm text-white/40 lg:table-cell`}>
                                                        {timeAgo(app.created_at)}
                                                        <div className="text-xs text-white/35">{sourceText(app)}</div>
                                                    </td>
                                                    <td className={`${TD} whitespace-nowrap`}>{statusCell(app)}</td>
                                                    <td className="border-b border-white/[0.08] py-2.5 pl-2.5">
                                                        <div className="flex items-center justify-end gap-1.5">{primaryButton(app)}{rowMenu(app)}</div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                </div>
                                ) : (
                                <div>
                                    {listRows.map((row) => {
                                        if (row.kind === 'draft') return draftRowPhone(row);
                                        const { app } = row;
                                        return (
                                        <div
                                            key={app.id}
                                            onClick={() => setSelectedId(app.id)}
                                            className={`flex items-center gap-3 border-b border-white/[0.08] py-3 transition-colors duration-500 ${flashId === app.id ? 'bg-infrared/[0.07]' : ''}`}
                                        >
                                            {avatar(app)}
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                    {roleDot(app.role)}
                                                    <span className="truncate font-semibold">{nameOf(app)}</span>
                                                </div>
                                                <div className="truncate text-xs text-white/40">
                                                    {[app.role, kindLabel(app), filter === 'invited' ? null : app.city, filter === 'all' ? STATUS_LABELS[app.status] : filter === 'invited' ? `invited ${timeAgo(app.invited_at)}` : timeAgo(app.created_at)].filter(Boolean).join(' · ')}
                                                </div>
                                                {app.application_type === 'ADD_PROFILE' && <div className="mt-1 flex flex-wrap gap-1">{addProfileTag(app)}</div>}
                                            </div>
                                            {primaryButton(app)}
                                            {rowMenu(app)}
                                        </div>
                                        );
                                    })}
                                </div>
                                )}
                            </>
                        )}
                    </>)}
                </main>

                {/* Detail: beside the list on wide screens, a sheet on phones and tablets */}
                {view === 'applications' && (selected || selectedDraft) && (
                    <div className="fixed inset-0 z-40 lg:static lg:z-auto lg:w-[380px] lg:flex-none" {...(isWide ? {} : { role: 'dialog', 'aria-modal': true, 'aria-label': selected ? nameOf(selected) : selectedDraft?.draft.profile.name })}>
                        <div className="absolute inset-0 bg-black/60 lg:hidden" onClick={() => setSelectedId(null)} />
                        <div key={selectedId} ref={sheetRef} tabIndex={-1} className="absolute inset-x-0 bottom-0 top-10 overflow-y-auto outline-none rounded-t-2xl border-t border-white/15 bg-[#121216] px-4 pb-10 pt-3 md:left-auto md:top-0 md:w-[420px] md:rounded-none md:border-l md:border-t-0 md:px-5 md:pt-6 lg:sticky lg:bottom-auto lg:h-screen lg:w-full lg:border-white/[0.08]">
                            <div className="mx-auto mb-3 h-1 w-10 rounded bg-white/15 md:hidden" />
                            {selected ? detail(selected) : selectedDraft && draftDetail(selectedDraft)}
                        </div>
                    </div>
                )}
            </div>

            {/* Phone bottom tabs */}
            <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/[0.08] bg-[#0a0a0c]/95 px-2 pb-6 pt-2 backdrop-blur md:hidden">
                {([
                    ['applications', 'Applications', <path key="a" d="M4 6h16M4 12h16M4 18h10" />],
                    ['insights', 'Insights', <path key="i" d="M4 20V10M10 20V4M16 20v-7M22 20H2" />],
                    ['moderation', 'Reports', <path key="m" d="M4 21V4h11l-1 4h6v9H9" />],
                ] as const).map(([v, label, icon]) => (
                    <button key={v} onClick={() => selectView(v)} className={`relative flex flex-col items-center gap-1 text-[11px] uppercase tracking-wider ${view === v ? 'text-white' : 'text-white/40'}`} style={HEAD}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{icon}</svg>
                        {label}
                        {v === 'moderation' && openReports > 0 && <span className="absolute -top-0.5 right-1 h-2 w-2 rounded-full bg-infrared" />}
                    </button>
                ))}
                <button onClick={() => setPhoneMenu(true)} className="relative flex flex-col items-center gap-1 text-[11px] uppercase tracking-wider text-white/40" style={HEAD}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
                    More
                    {/* Verification lives in this menu on phones: the dot says something waits there. */}
                    {!!verifyPendingCount && <span className="absolute -top-0.5 right-0 h-2 w-2 rounded-full bg-infrared" />}
                </button>
            </nav>

            {/* Phone menu: every view, verification, notifications, log out */}
            {phoneMenu && (
                <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
                    <div className="absolute inset-0 bg-black/60" onClick={() => setPhoneMenu(false)} />
                    <div ref={phoneMenuRef} tabIndex={-1} className="absolute inset-x-0 bottom-0 rounded-t-2xl outline-none border-t border-white/15 bg-[#121216] px-3 pb-8 pt-3">
                        <div className="mx-auto mb-3 h-1 w-10 rounded bg-white/15" />
                        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(navItem)}
                        <div className="mt-3 flex items-center justify-between border-t border-white/10 px-3 pt-4">{navFooter}</div>
                    </div>
                </div>
            )}

            {toast && (
                <div role="status" className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-lg border border-white/15 bg-[#1b1b21] px-4 py-2 text-sm text-white shadow-2xl shadow-black/60 md:bottom-8">
                    {toast}
                </div>
            )}
        </div>
    );
}
