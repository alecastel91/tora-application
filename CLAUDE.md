# TORA Landing Page Application - Project Documentation

## Overview
TORA Landing Page is a Next.js application for collecting pre-launch applications for the TORA platform. The application uses Supabase for database storage, Resend for email notifications, and supports multi-language translations. It's designed to collect applications from Artists, Agents, Promoters, and Venues interested in joining the TORA network.

- **Production URL**: https://torahub.io (Vercel deployment: tora-application.vercel.app)
- **Admin URL**: https://torahub.io/admin
  (password: set as `ADMIN_PASSWORD` in Vercel — never record the value here)
- **Tech**: Next.js 16, TypeScript, Tailwind v4, Framer Motion, Supabase, Resend, Vercel, Plausible
- **i18n**: 9 languages (EN/ES/FR/IT/PT-BR/JP/CN/TW/KR; TW = Traditional Chinese, stored as `zh-Hant`) in `src/translations/`. **All non-English wording follows `../TORA-Localization-Guidelines.md`** (absolute reference since 2026-12-10; it overrides any older terminology note in this file). Separate typed content system for `/founding` in `src/app/founding/_content/`.

## Deployment Topology (as of April 12, 2026)

**Local dev** (`npm run dev` → `localhost:3000`) → Supabase **Project 1** (`kujkzoaobkpqnbtpskpo`)
- Reads `.env.local` (in repo root, gitignored)
- Submissions land in Project 1 `waitlist` table
- Local admin dashboard manages Project 1 applications

**Production** (`tora-application.vercel.app`) → Supabase **prod, Singapore** (`zxalygiumroevtuajrqo`) since 2026-12-04.
The old Mumbai project (`jzhrtaivrfegxbvpkfjg`) is frozen, read-only, and deleted ~18 Dec 2026; never point anything at it.
- Vercel env vars (Production scope):
  - `NEXT_PUBLIC_SUPABASE_URL` = `https://zxalygiumroevtuajrqo.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = Singapore publishable/anon key
  - `NEXT_PUBLIC_BACKEND_API_URL` = Railway URL (legacy, kept for any client-side reads)
  - `BACKEND_API_URL` = Railway URL (server-side only, used by `/api/admin/send-invitation`)
  - `INVITATION_API_KEY` = Railway's value (server-side only — never `NEXT_PUBLIC_`)
  - `NEXT_PUBLIC_ENV_MODE` = `production`
  - `RESEND_API_KEY` = Resend key

## Recent Updates (August 2026)

### /founding — multilingual founding-members page (replaces /foundingmembers)
- Route is **`/founding/[lang]`**, statically generated for en/es/fr/it/pt/jp/cn/kr;
  `/founding` and `/foundingmembers` redirect to `/founding/en` (next.config).
  Unlisted: noindex + robots disallow; `dynamicParams=false` (unknown lang → 404).
- Content lives in **`src/app/founding/_content/`** — one typed `FoundingContent`
  object per language + `types.ts`; **tsc enforces translation parity** (build fails
  on a missing key). NOT the global `src/translations/*.json` system.
- Language dropdown (`LangMenu`, top-left) links to `/founding/<code>` so language is
  shareable in the URL. CTAs carry it to the form: `/apply?start=role&lang=<code>`.
- Tap-to-explore drawers reuse the homepage `HomeDrawer`, which accepts optional
  `content`/`labels` override props (defaults keep the English homepage unchanged).
- Structure: hero (uppercase title) → Problem+Solution → role picker/deep-dives →
  5-step journey (Discover→Connect→Offer→Contract→Confirmed) → Touring → Why →
  CTA with **pricing note** (free to join, applications reviewed; Premium tier;
  founding = 3 free months **from signup**, not from launch).
- Screenshots in `public/home/` + `public/founding/shots/` are real app captures
  with a composited iOS status bar (9:41) — script pattern in session scratchpad;
  `discover` is a video (`discover.mp4`), no status bar by design.

### Translation program — all 8 languages natively reviewed
- A native JP reviewer's PDF set the bar; every language then got a native pass
  (founding + website catalogs), CN/KR got adversarial second opinions, and a
  full 8-language transcript PDF went to external reviewers (3 deltas came back).
- **PT is Brazilian Portuguese** (você, turnê, cachê; venue = **Venue**; BR city
  names). Terminology now lives in `../TORA-Localization-Guidelines.md` (JP venue
  ヴェニュー, booking ブッキング; CN 艺人/经纪人/主办方/场地 + 演出/演出邀约; TW Taiwan
  usage; KR 아티스트/에이전트/프로모터/베뉴; ES/FR/IT/PT Venue + Booking).
- Brand terms stay English everywhere: TORA, Premium, Monthly, Yearly, Tour Kickstart (NOT "Kickstarter"),
  "WHERE MUSIC MEETS" (incl. the `tagline` key), torahub.io,
  role names as labels. `where_music_meets` and `tagline` are both English in all 8.

### Homepage cards = founding cards
- The role and process sections render the founding-page card anatomy and wording.
  Data: `home.data.tsx` — `ROLES` (label/descKey/color/icon) and **`JOURNEY`**
  (discover/connect/offer/contract/confirmed → HomeDrawer ids). `SOLUTIONS` is now
  **icon-only** and exists solely as the `/features` page icon source.
- Card copy keys (`home_journey_*`, `home_role_*_desc`, `home_tap_explore`) were
  extracted from the founding content, so `/` and `/founding` share sentences.
- Card surface: half-glass `rgba(13,13,18,0.5)` + blur (NodeField dots read as
  bokeh); mobile uses founding-style horizontal rows.

### Apply flow
- All apply CTAs link **`/apply?start=role`** (skips the globe intro, lands on the
  role step); optional `&lang=XX` preselects the form language (writes
  `tora-language` localStorage before the provider's restore effect re-reads it).
- **Agent step**: agency website is mandatory (it anchors agent verification's
  email-domain match — see tora-backend) with a JS submit guard; the Instagram
  verification-notice is hidden for Agents (IG stays required). Empty optional
  fields insert NULL.
- Confirmation copy (all 8): invitation codes arrive **when TORA officially
  launches** — supports the launch-day-invitations plan (waves via admin sends).
- CTA wording is "Apply to Join" (never "membership" — read as pay-to-join);
  homepage ethos line says invitations are sent to approved applicants.

### Record-not-intermediary positioning + ToS rewrite (Aug 18)
- Money NEVER moves through TORA — site copy says record/track/confirm payments,
  never "manage payments"/"settlement"/"multi-currency". Feature card is
  "Contracts & Payment Records".
- **Terms of Service**: "Bookings and Deals" rebuilt as intro + four bolded
  clauses (`terms_bookings_sub1..4` + `_text`, `terms_bookings_close`): no payment
  processing / no enforcement / no responsibility for performance (cancellation
  terms recorded-not-enforced) / records-not-legal-advice. Dispute section opens
  scoped to you-vs-TORA. Effective August 2026, all 8 languages, legal register.
  **Lawyer review still outstanding** — draft at `~/Desktop/TORA-ToS-bookings-draft.md`;
  if counsel edits the EN, re-cascade translations (EN prevails per governing law).
- PT legal unified to feminine **"a TORA"** throughout.

### Security-audit deltas on this repo (from the app workstream, Aug 24-25)
- **F8-01**: invitation-email failures now surface to the admin UI (were
  fire-and-forget console logs); stale hardcoded admin password fully scrubbed
  from docs (F0-01) — admin auth is the server-side JWT flow, rotate via the
  `ADMIN_PASSWORD` env var.
- **F9-04**: Sentry **source-map upload is now enabled when configured**
  (SENTRY_AUTH_TOKEN present) — supersedes the May 9 note that maps were
  intentionally skipped.

### Gotchas (learned the hard way)
- **`--breakpoint-sm` is 384px** in globals.css — `sm:` fires on every phone. Use
  `md:` for phone/desktop layout switches.
- Translation JSONs use **blank-line grouping** — never rewrite them with
  `json.dump` (edit values line-wise; validate with `python3 -m json.tool`).
- JP headings that must not break mid-word: zero-width space (U+200B) at the break
  point + `break-keep` on the heading (used on the founding CTA heading).
- Admin "SIGNED UP" tab reads waitlist `status='SIGNED_UP'` — the **writer lives in
  tora-backend**: the register transaction promotes the INVITED waitlist row on code
  redemption (fixed Aug 25, `a52ea5b`, + prod backfill of the 6 existing signups).
  If the tab ever looks wrong again, look backend-side first.

## Recent Updates (July 20, 2026)

### Role colors — aligned to the app's source of truth
The homepage role tiles + admin role indicators now use the **canonical palette from
`tora-app/src/utils/roles.js`**: Artist `#6B5FFF` (indigo), Agent `#00C875` (green),
Promoter `#FFB800` (amber/yellow), Venue `#FF5757` (coral).
- **Gotcha:** an earlier "align to the app" pass (July 17, `7d7cb0d`) copied from
  `tora-app/src/styles/tora-theme.css`, which is **STALE** — it has promoter cyan
  `#00D4FF` and agent gold `#FFB800`. Do NOT copy from `tora-theme.css`. `roles.js`,
  `variables.css`, and `index.css` in tora-app all agree and are correct.
- Touched `home.data.tsx`, `admin/page.tsx` (promoter/agent were swapped), `admin/verification/page.tsx`.

### Home scroll cue — stronger invitation
The lone 20px `white/30` down-arrow in `HeroSection.tsx` was easy to miss, so many
visitors likely never scrolled past the hero. Replaced with a translatable **"EXPLORE"
label** (`scroll_explore` key, all 8 languages) above a **28px `white/55` arrow** with a
stronger bob. Skipped a "peek next section above the fold" idea — the next section
centers its headline in its own 70vh block over the same full-page animated backdrop,
so a peek would reveal only empty space, not real content.

## Recent Updates (July 17-19, 2026)

### Alignment + polish batch (mostly July 17)
- **SEO basics** (`69df9db`): `src/app/sitemap.ts`, `src/app/robots.ts` (disallow
  `/admin`, `/api/`), per-segment `layout.tsx` files giving each route its own
  title/description; `metadataBase` + title template in root `layout.tsx`.
- **Social preview** (`959ad04`→`c11f9f1`): branded `opengraph-image.png` /
  `twitter-image.png` in `src/app/` — TORA wordmark on full black with
  "WHERE MUSIC MEETS" centered below.
- **Privacy/terms accuracy** (`bd4a935`): effective date freshened to **July 2026**;
  EN collection statement now discloses the profile name.
- **Loader** (`9a6d467`): `TORALoader` spins the app's designer globe
  (`public/loading-globe.png`) instead of the old wireframe.
- **Emails** (`631f678`): all 5 react-email templates restyled with hosted brand assets
  (`www.torahub.io/email-assets/{tora-logo,tora-globe,instagram}.png`), infrared
  left-accent cards. Standard tier = **Free** (dropped 7-day Premium trial copy, `2a2fc6b`).
- **Apply form** (`7e4f2cb`, `10216d2`): input accessible names derived from placeholder;
  **localStorage draft persistence** (`tora_application_draft`, 7-day TTL, cleared on
  submit); agent display-name helper; venue/promoter Instagram guidance (enter the
  venue/event page, not personal, for recognition).

### Admin role filter (July 19, `2c077e7`→`7287c6a`)
- Role filter (All / Artist / Agent / Promoter / Venue) on the admin applications view,
  seated in the Applications/Recap header row, right-aligned on desktop.
- Admin card radius standardized `rounded-lg` → `rounded-xl`.

## Recent Updates (July 10-14, 2026)

### @tora.verify — identity verification Phase 1 (`8add1e2`, `a164542`)
- **Admin verification queue** at `src/app/admin/verification/page.tsx` — reviews
  identity-challenge submissions (this is the website/admin side; the challenge itself
  lives in tora-app / tora-backend).
- Waitlist admin header: **Verification** is now a button with a pending-count badge.

### Application form — genres + Free tier
- Multiple **custom "Other" genres** addable with a `+` (`c0a304f`).
- Standard invitation copy = **Free membership** (`2a2fc6b`).

## Recent Updates (July 2-8, 2026)

### Home scroll redesign — narrative single-page journey
Major rebuild of `/` from a static hero into a **scroll-driven narrative**
(`e06b54f`→`3c20db6`, `4281658`→`9dc3502`):
- `LenisProvider` smooth scroll; section stack in `src/app/page.tsx`:
  `HeroSection → NetworkFormation → RolesSection → SolutionsSection → EthosSection →
  FinalCtaSection`, over fixed `ParallaxBackdrop` + `WaveMesh` + `NodeField` (animated
  pink node network / wave-mesh background).
- Pinned/sticky beats, globe-morph into role/solution boxes, bespoke role icons, glass
  tiles, two-line role value copy, "no sentence-ending periods" copy style.
- `/about`, `/roles`, `/features` brought into the same home design language (`9dc3502`).
- Note: **`overflow-x-clip` (not `-hidden`)** on `<main>` — `-hidden` makes `<main>` a
  scroll container and breaks `position: sticky` in every pinned section.

### /apply orbital mark
The intro circle on `/apply` is the exact designer orbital sphere from `Intro.svg`
(`ab8ee01`), rendered as an image at **40% opacity over black** (`7c0f227`) and centered
vertically between the TORA logo and heading (`42a846f`). This `#F24E6D` orb is a
separate element from the app-wide `#FF3366` infrared.

### Mobile horizontal-scroll fixes
- `d6625dc` — cap ambient-glow width to viewport: `w-[70vh]` → `w-[min(70vh,100vw)]`.
- `e1ed7a2` — About page `.laser-line` divider (forces `absolute + w-full`) replaced
  with plain gradient utilities.

## Recent Updates (July 2, 2026)

### Searchable city picker + Recap analytics
- Apply form: **searchable city picker** replaces the zone/country/city dropdowns
  (`60784b1`).
- Admin: **Recap analytics tab** with memoized aggregations (`bbca62a`, `b66d4a1`);
  code-review fixes (`0b63a7a`).

### Repo hygiene note — TWO clones on Desktop
There are two clones of this repo: `~/Desktop/TORA_PROJECT/tora-application` (**active**,
where all work happens) and `~/Desktop/tora-application` (**stale**, was 9 days behind as
of July 20). Always work in the TORA_PROJECT clone. Also note: `tora-app` (member app,
Railway) is a **separate repo** — role colors there are the source of truth (see July 20).

## Recent Updates (May 22-25, 2026)

### Admin dashboard + apply form duplicate check routed through backend
RLS-on-all-tables (backend May 20) closed an anon-readable PII leak on the waitlist table but also broke this site's admin dashboard (couldn't SELECT) and the apply form's duplicate check (couldn't SELECT). All sensitive ops now go through Next.js proxy routes that call backend endpoints with `INVITATION_API_KEY` auth — `service_role` bypasses RLS. The only remaining anon-key operation is the apply form `INSERT`, which works after the backend added a single `INSERT TO anon` RLS policy on waitlist.

- **`/api/admin/waitlist` GET** → backend `GET /api/admin/waitlist` — list rows.
- **`/api/admin/waitlist/[id]` PATCH** → backend `PATCH /api/admin/waitlist/:id` — status / coupon_code / invited_at.
- **`/api/public/waitlist/check` GET** → backend `GET /api/public/waitlist/check` — returns only `{ exists, allowReapply }`, no PII.
- `admin/page.tsx` dropped the Supabase client entirely. Reads via `loadApplications()` + status updates via a single `patchWaitlistRow()` helper. The send-invitation duplicate check now scans the already-loaded applications array client-side instead of refetching.
- `ApplicationForm.tsx`: only the `INSERT` remains as direct Supabase (public, RLS-INSERT-policy-allowed). The duplicate check before email step goes through `/api/public/waitlist/check`.

### Application copy — "later this year" + Instagram CTA
Pre-launch context: applications opened May 22, the platform launches later in 2026. Confirmation screen + email needed clearer expectation-setting so silence in the inbox between application and invitation feels expected rather than worrying.

- `translations/{EN,IT,FR,ES,PT,JP,KR,CN}.json` — `application_received_message` appends "...later this year. Follow @tora.hub on Instagram for launch updates." `step_launch_access_text` rewritten to lead with the timeline.
- `emails/application-received.tsx` — Step 3 (Launch Access) now leads with "TORA launches later this year"; patience paragraph adds an Instagram follow link to `@tora.hub` before the support email.

### Email check icon — transparent SVG to survive Gmail iOS dark-mode inversion
The Resend-hosted PNG had an opaque dark background that matched the email's dark theme on most clients but rendered as a black square on Gmail iOS clients that auto-invert dark emails to light. Swapped to the existing transparent `check.svg` at `www.torahub.io/email-assets/check.svg` (canonical www URL avoids the apex→www 307 redirect — some email clients refuse to follow redirects on `<img>`).

## Recent Updates (May 15-19, 2026)

### Email rendering fixes (driven by contract-email work in tora-backend-sql)
- `emails/EmailHead.tsx` — the dark-mode force `body, table, td, div, .body-bg { background-color: #000 !important; color: #FFFFFF !important; }` was too aggressive. The `td/div` blanket override was trampling the deliberate `rgba(30,30,30,0.6)` card backgrounds on inner `<Section>` elements (which render as `<table>`), and the `p/span/a` color override was killing the pink invitation-code styling. New rule scopes the force-dark to `body, .body-bg` only and limits the light-mode override to `h1, h2, h3` — inline pink colors on the invitation code, links, and tier title now render correctly.
- `emails/application-received.tsx` — check icon URL reverted from `https://www.torahub.io/email-assets/check.svg` (transparent SVG, had Gmail rendering issues that caused the earlier switch) back to the Resend-hosted pink-on-pink check at `https://resend-attachments.s3.amazonaws.com/64377867-89f3-4cd1-b14a-fe57f9636d55` — same one originally used and known good.
- `public/email-assets/contract-signed.svg` — new icon used by the tora-backend-sql contract-signed email (pink document with check inside a pink ring, same brand cue as the application-received check). Backend references this via `https://torahub.io/email-assets/contract-signed.svg`. **Requires this repo deploy before the prod contract email shows the icon correctly.**

## Recent Updates (May 13-14, 2026)

### Application form NEXT — double-click guard
A double-click on the NEXT button used to advance two steps because:
1. The 3 sync-validation steps had no `disabled` state. State-based guards lose the race because React batches setState within the same event tick, so two clicks both see the same false flag.
2. The framer-motion exit animation (~400ms) kept the old step's button clickable while the new step was rendering. Even after switching to a `useRef`, releasing the lock via `useEffect([step])` cleared the ref before the animation finished, so the second click landed on the still-visible old button and advanced again.

Fixed by:
- `lockRef` instead of state — updates synchronously, so the second click in the same tick sees `lockRef.current=true` and returns early.
- Releasing the lock via `setTimeout(() => { lockRef.current = false }, 500)` — outlives the 400ms framer transition. The button (and any other path through nextStep/prevStep) stays gated through the animation.

The email step (async — Supabase duplicate check) was already guarded by the `stepSubmitting` state. The fix above covers the sync steps, the role-card click path, and rapid Enter-key submission.

## Recent Updates (May 10-12, 2026)

### Selective Supreme font (Pangram Pangram)
- New `--font-supreme` variable loaded via `next/font/local` in `src/app/layout.tsx`. Self-hosted `.otf` files in `src/app/fonts/supreme/` (300/400/500/700 weights — Supreme has no SemiBold 600 in the family, so anywhere `font-semibold` falls under Supreme the browser picks the nearest weight).
- Used on three element classes, falling back to Space Grotesk if Supreme fails to load:
  - Home: "WHERE MUSIC MEETS" tagline + "APPLY FOR MEMBERSHIP" CTA
  - About / Roles / Features: subtitle + Apply CTA
  - Privacy / Terms / Data-Deletion: subtitle only (no CTA on legal pages)
- Every other element keeps Rajdhani + Space Grotesk untouched.

### Brand framing — electronic → club music industry
- Page metadata (`title` + `description`) → "TORA - Where Music Meets" + "The professional network for the club music industry…" (this is what WhatsApp/Telegram/Slack pull for link previews; cache busts on first paste in a fresh chat).
- Hero copy in `components/sections/infrared/AboutApply.tsx` + `LogoEmergence.tsx`.
- Terms text (`terms_text_1`) in EN.json and JP.json. JP went 電子音楽業界 → クラブミュージック業界 — flag for a native-speaker check when convenient.

### Middleware → proxy rename (already in May 9 section above; staying)

### Font preview branch (now deleted)
- Briefly maintained a `font-preview-khand-supreme` branch to evaluate full-site swap with Khand + Supreme via Vercel preview deploys. Decision: keep Rajdhani/Space Grotesk site-wide, add Supreme selectively (see above). Branch removed from local + remote.

## Recent Updates (May 9, 2026)

### Performance trim
- `src/app/layout.tsx` — Orbitron font loaded weights cut from `[400, 500, 600, 700, 800, 900]` to `[400, 900]`. Codebase only ever applies `font-black` (900) to Orbitron headings; 400 kept as fallback for any heading without an explicit weight class. Drops 4 woff2 files (~100KB transferred on first load).
- Deleted three unused public images (`tora-globe-animation.gif` 723KB, `logo_original.png` 196KB, `logo_new.png.PNG` 196KB dupe). Grep confirmed zero source references; the email-based GIF lives at a Resend S3 URL, not in `/public`.
- After deploy, Lighthouse mobile perf 83 → 90. Desktop perf is TBT-bound and varies wildly run-to-run (saw 70 → 99 in same 5 min window) — single-run scores are noise; treat as directional.

### Sentry error monitoring (EU region)
- New file `instrumentation.ts` + 3 runtime configs (`sentry.{server,edge,client}.config.ts`)
- `next.config.ts` wrapped with `withSentryConfig` — events tunneled through `/monitoring` route to bypass ad-blockers
- Server uses `SENTRY_DSN`, client uses `NEXT_PUBLIC_SENTRY_DSN` (same value, public-by-design)
- No-op when DSN unset (local dev stays clean)
- Vercel env vars added; alert rule configured to email `admin@torahub.io` on every new issue (verified end-to-end with a test exception → email arrived)

### Content Security Policy + security headers
- `next.config.ts` now sets CSP + 4 supporting headers (X-Frame-Options DENY, X-Content-Type-Options, Referrer-Policy, Permissions-Policy disabling camera/mic/geo)
- CSP allows: self, Vercel Analytics, Vercel Insights, Supabase REST, Railway backend, Resend / Flaticon for img-src
- `'unsafe-inline'` and `'unsafe-eval'` retained on script-src — Next.js inlines hydration scripts and Framer Motion uses eval; eliminating would require per-request nonces (significant refactor for marginal gain pre-launch)
- Verified: pages still render, no CSP violations in browser console

### Favicon
- Replaced default Vercel triangle (`favicon.ico`) with `src/app/icon.svg` — pink globe rotated 45° on black rounded square. Recognizable at 16-32px.

## Recent Updates (May 8, 2026)

### Email Deliverability & UX Pass
- **TORALoader** (`src/components/ui/TORALoader.tsx`) — new reusable rotating pink-globe loader. Replaces text/Unicode spinners across `ApplicationForm`, `WaitlistModal`, and the admin dashboard loading state. Stroke widths scale inversely with size for consistent display weight (~1.5px primary, ~1px secondary).
- **Country code dropdown bug fix** (`ApplicationForm.tsx`): display order changed from `+1876 Jamaica` to `Jamaica (+1876)` so browser typeahead matches by country name. Was unmatchable because every option started with `+`.
- **Invitation email rewrite** (`api/send-invitation/route.ts` + `emails/invitation-accepted.tsx`):
  - Personalized subject: `${firstName}, your TORA invitation is ready`
  - Plain-text fallback added (Gmail/Outlook penalize HTML-only)
  - `replyTo: support@torahub.io` (positive emails only — decline email intentionally has no replyTo)
  - `List-Unsubscribe` + `List-Unsubscribe-Post` headers
  - CTA URL now reads `NEXT_PUBLIC_APP_URL` env var (dev → local app, prod → app.torahub.io)
- **Email dark-mode forcing** (all 5 templates): added `<meta name="color-scheme" content="dark" />` + `<style>` block with `prefers-color-scheme` media queries + `!important` overrides. Defeats most clients' auto-inversion. Extracted to shared `<EmailHead>` component (`emails/EmailHead.tsx`).
- **Email asset**: `public/email-assets/check.svg` — transparent SVG (pink check + circle) replaces the old dark-bg PNG in `application-received.tsx`. Renders correctly on both dark email body and Gmail-iOS-inverted white body. URL uses canonical `www.torahub.io` to skip the apex-to-www redirect.
- **Vercel Web Analytics** added (cookie-free, GDPR-compliant). Package `@vercel/analytics` + `<Analytics />` in `src/app/layout.tsx`. Enabled in Vercel dashboard → Analytics tab.

### Gmail iOS rendering note
Gmail iOS auto-inverts dark emails for some users in light mode — discovered to be **non-deterministic across users**, likely Gmail A/B test buckets. Decision: ship dark theme as-designed; ~80–90% of users see emails correctly. The minority who get inversion see a "stamp" variant (logo + globe as black squares on white body) which is still readable.

### Admin Dashboard: GDPR + Row Cleanup
- **`Delete (GDPR)` button** (red, action column bottom) — shows a dry-run preview of all records that would be wiped (user + profiles + deals + tours + invitations + waitlist) and asks for confirmation before deletion. Backed by `POST /api/admin/delete-user` proxy → `tora-backend-sql /api/admin/delete-user`. Use only for genuine GDPR Article 17 requests.
- **Small `X` button** (bottom-right of each row, faint gray) — removes only that single waitlist row. Does NOT touch the user account, profiles, deals, or other rows for the same email. Use for duplicates / spam / test data. Backed by `POST /api/admin/delete-waitlist-row`.
- Both endpoints are protected by the existing admin middleware (httpOnly session cookie) and forward to Railway with `INVITATION_API_KEY`.

### Phase 2: Secrets Hygiene
- **`INVITATION_API_KEY` rotated** on May 8 (was historically committed in `tora-backend-sql/CLAUDE.md`). Vercel + Railway both updated; old value returns 401, new value passes through the proxy chain end-to-end.
- **`.gitleaksignore`** added — both findings here are Supabase anon keys (public-by-design), documented as known-safe.
- **`SECRETS.md`** added — internal reference for where every Vercel env var lives, which ones are Sensitive, rotation procedures, and after-incident response. Includes one logged incident (the 2026-05-08 INVITATION_API_KEY rotation).

## Recent Updates (May 6, 2026)

### Phase 1 Pre-Launch Hardening — Admin Auth + Email Deliverability
- **Admin dashboard auth fully rewritten** (replaces hardcoded `tora2026admin` + sessionStorage flag)
  - New routes: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/session`
  - New file `src/lib/adminAuth.ts` — JWT signing/verification helpers (uses `jose` library, ~6.2.3, Edge-runtime compatible)
  - New `src/middleware.ts` — protects `/api/admin/*` (except login/logout/session) plus `/api/send-invitation`, `/api/send-decline`, `/api/send-add-profile-approved`. Public routes (`/`, `/apply`, `/api/waitlist`, `/api/send-email`) unaffected.
  - `src/app/admin/page.tsx` updated: handleLogin POSTs to login route; useEffect hits session route; handleLogout POSTs to logout route. No more client-side password comparison.
  - Cookie: `admin_session`, httpOnly, secure (in prod), sameSite=lax, HS256-signed, 24h TTL
  - DevTools `sessionStorage.admin_authenticated = true` bypass no longer works
  - Required env vars: `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET` (server-side only, set in Vercel Production scope)
  - Shipped via PR #1 (merged to main, Vercel auto-deployed)
- **Email DMARC upgraded to `p=quarantine`** for `torahub.io`
  - Previous: `v=DMARC1; p=none;` (monitor-only, no enforcement, no reports)
  - New: `v=DMARC1; p=quarantine; pct=100; rua=mailto:admin@torahub.io,mailto:alessandro.castelbuono@gmail.com; sp=quarantine; adkim=r; aspf=r;`
  - DKIM (`resend._domainkey.mail.torahub.io`) and SPF (`send.mail.torahub.io`) were already verified — no changes needed there
  - DNS managed at Namecheap; record edited under torahub.io → Advanced DNS → `_dmarc` TXT record
  - Verified deliverability via mail-tester.com: **10/10 score**
- **Next.js deprecation warning**: `middleware.ts` convention is deprecated in Next.js 16.1 (rename to `proxy.ts` pending in future major version). Auto-aliased for now, no functional impact.

## Recent Updates (May 5, 2026)

### Navigation Refinements
- Removed "Apply" from top nav — replaced with rotating pink globe SVG linking to home
- "Apply For Membership" CTA added at bottom of About, Roles, Features pages (not legal pages)
- ADMIN coupon package added to admin dashboard (lifetime premium)

## Recent Updates (May 3-4, 2026)

### Website Redesign — Raya-Inspired Presentation
- **New homepage** (`/`): TORA logo, "WHERE MUSIC MEETS" tagline, "Apply For Membership" CTA (pink hover)
- **Application form** moved to `/apply` — skips splash, goes straight to globe screen
- **New pages**: `/about` (manifesto), `/roles` (4 role cards with color-coded icons), `/features` (10 feature cards with pink icons)
- **Legal pages**: `/privacy` (comprehensive, Raya-level), `/terms` (Singapore governing law), `/data-deletion`
- **Navigation**: TopNav (Apply, About, Roles, Features) + BottomNav (Privacy, Terms, Social, Language picker)
- **Fonts**: Rajdhani for titles, Space Grotesk for all body text
- **Deleted old pages**: `/mission`, `/whats-coming`, `/policy`, `/who-we-are`
- **Deleted unused components**: `Navbar.tsx`, `Footer.tsx`, `LandingPage.tsx`

### Full i18n — 8 Languages
- All pages translated: EN, ES, FR, IT, PT, JP, CN, KR (516 keys per language)
- Language picker in bottom nav with native labels (日本語, 中文, 한국어)
- Legal pages translated with proper legal register per language
- "WHERE MUSIC MEETS" stays in English across all languages (brand tagline)

### Existing-User Invitation Collision (Option B)
- Backend auto-creates second profile when admin sends invitation to existing email
- Application form warns user: "An account already exists, new profile will be added to existing account"
- Admin dashboard confirms before adding profile to existing user

### Custom Domain
- `app.torahub.io` → tora-app-sql (main app) — live
- `torahub.io` → tora-application (website + apply + admin) — configured

## Recent Updates (May 2, 2026)

### Application Decline Email
- **New email template**: `emails/application-declined.tsx` — matches existing email design (black bg, TORA logo, pink accents)
- **New API route**: `src/app/api/send-decline/route.ts` — sends decline email via Resend
- **Admin dashboard**: Decline button now sends email automatically (fire-and-forget)
- Subject: "Application Update - TORA", from: `noreply@mail.torahub.io`
- Tone: respectful, encourages re-applying in the future

### Application Form Improvements
- **Early duplicate check**: Email duplicate validation moved from final submit to email step (step 2)
- User sees "already applied" error immediately when entering email, not after completing the whole form
- **Declined applications can re-apply**: Duplicate check excludes `DECLINED` status entries
- **Spam folder note**: Error message now says "Check your inbox (and spam folder) for updates"

## Recent Updates (April 11-12, 2026)

### Admin Invitation Flow — Server-Side Proxy Route
- **Critical bug fix**: The previous "Send Invitation" flow called the backend's `/api/invitations/create` endpoint **directly from the browser** with `INVITATION_API_KEY` read from `process.env`. But Next.js refuses to expose any non-`NEXT_PUBLIC_*` env var to the browser, so the API key was ALWAYS undefined client-side, and the hardcoded fallback didn't match Railway's real key. The call always returned 401, and the failure was swallowed by a fire-and-forget fetch.
- **Result of the bug**: Supabase row got marked `INVITED`, an email got sent with a coupon code, but no row was ever created in the backend's `invitations` table. Users received codes that didn't exist → signup always failed.
- **Fix**: New server-side route at `src/app/api/admin/send-invitation/route.ts` reads `INVITATION_API_KEY` and `BACKEND_API_URL` from `process.env` (which works server-side) and proxies the POST to Railway with the correct `x-api-key` header.
- **Reordered admin flow**: backend invitation is now created FIRST. If backend rejects (wrong key, downtime, validation error), Supabase is NOT updated and the admin sees a clear error (not silent failure).
- **Error handling**: replaces fire-and-forget `console.error` with thrown errors that propagate to the UI.

### Email Tier Label — Now Reflects Coupon Package
- `src/app/api/send-invitation/route.ts` was hardcoding "Founding Member" regardless of which package the admin selected.
- Now maps `couponPackage` to:
  - `FOUNDING` → "Founding Member · 3 months Premium · Complimentary"
  - `LAUNCH` → "Launch Member · 1 month Premium · Complimentary"
  - `INFLUENCER` → "Influencer Member · 12 months Premium · Complimentary"
  - `STANDARD` → "TORA Member · 7-day Premium Trial" (intentionally avoids saying "Standard")

### Local Dev Env Vars
- `.env.local` now includes `BACKEND_API_URL` (server-side, no `NEXT_PUBLIC_`) and `INVITATION_API_KEY` for the new admin proxy route to work locally
- The existing `NEXT_PUBLIC_BACKEND_API_URL` is kept for any legacy client-side reads — both can coexist

### Known Issue (deferred)
- **Existing-user invitation collision**: when admin re-sends an invitation for an email that already has a User in the backend, the backend creates a new invitation row but does NOT update the existing user's profile or change subscription tier. New application data is silently ignored. Two possible fixes (Option A: block; Option C: create a second profile under existing user). Track for next session.

## Recent Updates (April 1, 2026)

### Database Schema Migration - Name Fields Split  
- **Migration Complete**: Split \`full_name\` field into \`first_name\` and \`last_name\`
  - **Date**: March 31, 2026
  - **Migration File**: supabase-add-name-columns.sql
  - **Changes**:
    - Added \`first_name TEXT\` column to both \`waitlist\` and \`waitlist_test\`
    - Added \`last_name TEXT\` column to both \`waitlist\` and \`waitlist_test\`
    - Removed \`full_name\` column from both tables
  - **Code Updates**:
    - ApplicationForm.tsx: Updated to save separate name fields (lines 362-363, 412-413)
    - admin/page.tsx: Updated TypeScript interface and all references
  - **Status**: ✅ Deployed to production (Vercel)

### Environment Separation System
- **Test Environment**: Created separate \`waitlist_test\` table for development/testing
  - **Purpose**: Allows testing without affecting production data
  - **Implementation**: Dynamic table selection based on \`NEXT_PUBLIC_ENV_MODE\`
  - **Local Development**: Uses \`test\` mode by default
  - **Production (Vercel)**: Uses \`production\` mode

- **Environment Modes**:
  - \`production\`: Uses \`waitlist\` table (real production data)
  - \`test\`: Uses \`waitlist_test\` table (test/development data)

### Admin Dashboard Updates
- **Dynamic Table Selection**: Admin dashboard now respects \`NEXT_PUBLIC_ENV_MODE\`
  - Test mode: Shows data from \`waitlist_test\`
  - Production mode: Shows data from \`waitlist\`
- **Name Field Updates**: All 8 references to \`full_name\` updated to use \`first_name\` and \`last_name\`
  - Display name calculation: \`\${first_name} \${last_name}\`
  - Search functionality: Searches both first and last names
  - Email sending: Uses \`first_name\` for personalization

### Genres List Update
- **Removed**: "Acid"
- **Added**: "Pop" (in alphabetical order)
- **Total Genres**: 36 music genres supported

### Debugging Enhancements
- **Console Logging**: Added comprehensive logging to ApplicationForm.tsx
  - Logs environment mode, table name, and Supabase URL before insert
  - Logs success/failure with detailed error messages
  - Helps troubleshoot production deployment issues

## Key Features

### Multi-Step Application Form
1. **Step 1**: Contact Information (phone, role, name, email)
2. **Step 2**: Location & Music Profile (zone/country/city, genres)
3. **Step 3**: Professional Links (social media, website, etc.)

### Admin Dashboard
- Password-protected management interface
- View/filter/search applications
- Approve, decline, or send invitations
- Dynamic table selection based on environment mode

### Multi-Language Support
9 languages supported: English, Spanish, French, Italian, Brazilian Portuguese, Japanese, Simplified Chinese, Traditional Chinese (Taiwan usage), Korean — wording per `../TORA-Localization-Guidelines.md`

### Email Integration
- Resend API for transactional emails
- Application confirmation emails
- Invitation emails with coupon codes

## Environment Configuration

### Local Development (.env.local)
\`\`\`env
NEXT_PUBLIC_SUPABASE_URL=https://kujkzoaobkpqnbtpskpo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=[anon key]
NEXT_PUBLIC_ENV_MODE=test
RESEND_API_KEY=[resend key]
\`\`\`

### Vercel Production
\`\`\`env
NEXT_PUBLIC_SUPABASE_URL=https://kujkzoaobkpqnbtpskpo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=[anon key]
NEXT_PUBLIC_ENV_MODE=production
RESEND_API_KEY=[resend key]
\`\`\`

### Switching Modes Locally
\`\`\`bash
# Switch to test mode
sed -i '' 's/NEXT_PUBLIC_ENV_MODE=production/NEXT_PUBLIC_ENV_MODE=test/' .env.local
rm -rf .next && npm run dev

# Switch to production mode
sed -i '' 's/NEXT_PUBLIC_ENV_MODE=test/NEXT_PUBLIC_ENV_MODE=production/' .env.local
rm -rf .next && npm run dev
\`\`\`

## Database Schema

### Tables
- **waitlist** - Production applications
- **waitlist_test** - Test/development applications

### Key Columns
\`\`\`
id, created_at, phone_number, role
first_name, last_name, profile_name, email
zone, country, city, genres
instagram, resident_advisor, soundcloud, website, linkedin
agency_name, venue_capacity
status, coupon_code, invited_at
\`\`\`

### RLS Policies
- Row Level Security: DISABLED (public insert access required)

## Supported Data

### Roles
Artist, Agent, Promoter, Venue

### Genres (36 total)
Afro House, Afrobeat, Amapiano, Ambient, Bass, Dancehall, Deep House, Disco, Downtempo, Drum & Bass, Dub Techno, Dubstep, EBM, Electro, Experimental, Funk/Soul, Garage, Hardcore, Hip Hop, House, IDM, Industrial, Italo Disco, Jazz, Jungle, Melodic Techno, Minimal, Noise, **Pop**, Progressive House, Psytrance, R&B, Reggaeton, Tech House, Techno, Trance

### Zones & Locations
- **Zones**: Africa, Americas, Asia, Europe, Oceania
- **Countries**: 40+ across all zones
- **Cities**: 200+ major cities worldwide

## Running the Application

\`\`\`bash
# Install
npm install

# Development
npm run dev

# Build
npm run build

# Access
http://localhost:3000 (local)
http://192.168.2.101:3000 (network)
\`\`\`

## Admin Access
- **URL**: /admin
- **Password**: set via the `ADMIN_PASSWORD` env var in Vercel (never documented here).
  The old literal was rotated; do not commit a password to this file.
- **Features**: View, filter, approve, decline, send invitations

## Common Tasks

### Add a Genre
1. Edit \`src/components/sections/infrared/ApplicationForm.tsx\`
2. Find \`genresList\` array (line ~171)
3. Add in alphabetical order
4. Commit and push

### Change Admin Password
Admin auth is server-side (JWT via `src/lib/adminAuth.ts`); there is no password
literal in the code. Rotate the `ADMIN_PASSWORD` env var in the Vercel project
(Production scope) — no code change or deploy needed.

### Database Migrations
1. Write SQL migration file
2. Test on Supabase SQL Editor
3. Run on production Supabase
4. Update TypeScript code
5. Deploy via Git push

## Tech Stack
- Next.js 16.1.6 with Turbopack
- TypeScript
- Tailwind CSS
- Framer Motion
- Supabase (PostgreSQL)
- Resend (Email)
- Vercel (Hosting)

## Status
✅ **Production Ready**
- All features working
- Database migrations complete
- Environment separation implemented
- Vercel deployment successful

---

**Last Updated**: August 25, 2026  
**Version**: 2.2.0  
**Repository**: https://github.com/alecastel91/tora-application  
**Active local clone**: ~/Desktop/TORA_PROJECT/tora-application (not ~/Desktop/tora-application)
