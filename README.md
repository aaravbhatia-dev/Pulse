# StudyFit

**Study like an athlete. Peak on exam day.** StudyFit is an installable PWA that turns revision into a training block: three daily Activity Rings (Focus · Syllabus · Wellness), spaced-repetition Cycle Test plans, a Cambridge exam schedule with live countdowns and an automatic **Exam Taper Mode**, adaptive burnout guardrails, and Strava-style friend squads with live "studying now" presence.

```
npm install
npm run dev        # → http://localhost:3000
```

With no Supabase keys, StudyFit boots straight into **local demo mode**: a 3-step onboarding, then 12 weeks of realistic training history, a live Cycle Test plan, sample exam dates (including a mock 2 days out, so Taper Mode is on) and a self-running demo squad. Everything persists to `localStorage` and works offline.

---

## Features

| Tab | What it does |
|---|---|
| **Today** | Animated 3-ring hero card with tap-to-expand breakdowns, streak, Weekly XP, multiplier/cap badges · **Share to Instagram Story** (1080×1920 PNG) · **All 3 Rings Closed celebration** · Today's Training Queue (cycle-test tasks, carried-over misses, due spaced reviews, one-tap Start) · live countdown strip for cycle tests, mocks and Cambridge papers · 12-week consistency heatmap |
| **Train** | Warm-Up (25m) / Drill Set (45m) / Match Sim (90m) on any sub-topic · full-screen **Zen Focus** with a breathing countdown ring, wake lock and tab-title timer · **Focus Lock** (fullscreen, leave detection, hold-3s-to-unlock, +25 XP when unbroken) · procedural **Web Audio** soundboard (brown noise, soft rain, 4 Hz binaural drone; no audio files) · post-session debrief (RAG confidence, past-paper score PRs, lost-mark tags) · guided 5-minute eye & stretch recovery · offline session logging · PR board |
| **Plan** | **Cycle Test builder** with a **Portion Estimator** (daily minutes needed from your Red/Amber/Green topics), a live scheduler preview, rest days and a rebalance button · **Exam Schedule Manager** with paper templates (0625/42, 0580/22…), AM/PM sessions, same-day double and timetable-clash detection, per-paper readiness · **Syllabus & Weakness Tracker** with official chapter/sub-topic trees for 0580, 0607, 0625, 0620, 0610, 0417, 0450, 0500, 0520, 0530, RAG pills, error badges and filters |
| **Wellness** | 10-second vitals check-in (sleep, stress, water, mood) · **adaptive workload engine** · hydration counter · 2-min desk stretch, 20-20-20 eye rest, 5-min guided reset · sleep trend chart |
| **Squads** | Create/join with a 6-character code · live presence via Supabase Realtime (`squad:<id>`) · anti-burnout weekly leaderboard · real-time feed with optimistic ⚡ Kudos |

### Scoring and guardrails

| Rule | Value |
|---|---|
| XP | 1 per focus minute + 25 per completed debrief + 25 per unbroken Focus Lock session |
| Focus Lock | Fullscreen + wake lock; leaving the app for 2s+ counts as a break (alert tone, warning, bonus lost, `distraction_count` logged); exiting takes a 3-second hold, which also forfeits the bonus |
| Balance multiplier | ×1.5 on days when all three rings close |
| Anti-burnout cap | 120 XP/day when the Wellness ring is under 50% **or** sleep is under 6h |
| Recovery mode | Sleep < 6h or stress ≥ 4 → Focus target −25%, Match Sims become Warm-Ups, recovery banner |
| Exam Taper Mode | Within 72h of any scheduled paper (official or mock): heavy timed work becomes light active recall, plus a sleep-first prompt |
| Rings | Focus = minutes ÷ goal (after recovery reduction) · Syllabus = debriefed sessions ÷ clamp(goal/30, 2, 4) · Wellness = sleep 50 + stress 20 + hydration 15 + recovery breaks 15, closes at 80 |

The leaderboard is computed **server-side** by `get_squad_leaderboard()` with exactly the same rules as `lib/metrics.ts`, so squadmates only ever receive totals, never raw vitals.

---

## Connecting Supabase

1. **Create a project** at [supabase.com](https://supabase.com).
2. **Run the schema:** open *SQL Editor → New query*, paste `supabase/schema.sql` and run it. It's idempotent, so you can re-run it after upgrades.
3. **Auth settings** (*Authentication → URL Configuration*):
   - Site URL: `http://localhost:3000` (and later your production URL)
   - Redirect URLs: `http://localhost:3000/auth/callback`, `https://your-domain/auth/callback`
4. **Sign-in emails** (*Authentication → Emails*): StudyFit signs students in with a one-tap **sign-in link** (no code to type). Set up custom SMTP (e.g. Brevo) so you aren't limited to Supabase's built-in 2 emails/hour, and optionally brand the *Magic Link* template. The link must be opened in the same browser it was requested from.
5. **Environment:** `cp .env.example .env.local`, then fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from *Project Settings → API*.
6. Restart `npm run dev`. You'll land on `/login`. "Explore the demo" is still available there.

### Restricting sign-ups to your school

Enforced in the database by a `before insert` trigger on `auth.users`:

```sql
insert into public.school_domains (domain) values ('myschool.edu.in');            -- subdomains allowed too
insert into public.access_codes (code, label, max_uses) values ('STUDYFIT-2027', 'Year 10', 200);
```

Leave both tables empty for open sign-up. Set `NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS=myschool.edu.in` to show the hint and validate on the sign-in screen as well.

### Private presence channels (optional)

The schema adds RLS policies on `realtime.messages` that only admit squad members to `squad:<uuid>` topics. To enforce them, enable *Realtime → Settings → Private channels only*, then set `NEXT_PUBLIC_SUPABASE_PRIVATE_REALTIME=true`.

### Privacy model (RLS)

- `wellness_logs`, `topic_mastery`, `cycle_tests`, `cycle_test_tasks`, `exam_schedules`, `study_sessions` → `auth.uid() = user_id` only.
- `profiles`, `activity_feed` → yourself, plus users who share an **accepted** squad with you, via the `SECURITY DEFINER` helper `is_squad_member()`. That avoids recursive policies on `squad_members`.
- Squad creation, joining and leaving go through `create_squad()`, `join_squad()` and `leave_squad()` RPCs. Non-members can't read squads, so invite codes are only resolved server-side.
- `activity_feed` and `activity_kudos` are published to `supabase_realtime`. Kudos use `replica identity full` so live counters can decrement.

---

## PWA

- `public/manifest.json`: standalone display, maskable icons, shortcuts (Warm-Up, Check-in, Squads).
- `public/icons/`: concentric-ring app icon (SVG + 192/512/maskable/apple-touch PNGs).
- `public/sw.js`: network-first app shell with an offline fallback, cache-first hashed assets. It's only registered in production builds, so it never fights hot reload:

```
npm run build && npm start
```

To install on a phone, open the deployed HTTPS URL. On iOS: Safari → Share → Add to Home Screen. On Android/desktop Chrome: use the install prompt (also in *Settings → Install StudyFit*).

### New in StudyFit 1.1

- **Rebrand:** every screen, the manifest, metadata and `localStorage` keys (`studyfit_*`). Data saved under the old `pulse:*` keys is copied over automatically on first load (`lib/bootScript.ts`).
- **Feature Tour** (`components/FeatureTour.tsx`): five interactive steps shown once after onboarding (`studyfit_tour_completed`), replayable from the **?** Guide button in the header or from Settings.
- **Rings Closed celebration** (`components/RingsClosedCelebration.tsx`): fires the moment the third ring closes, once per calendar date, with a ring glow sweep, a 24-particle burst and a haptic pulse. Preview it from Settings → *Preview Celebration*.
- **Instagram Story sharing** (`utils/instagramShare.ts`, `components/ShareRingsModal.tsx`): a dependency-free canvas renderer. On phones the native share sheet opens (pick Instagram → Story); desktops get a download.
- **Focus Lock** on the Train screen, on by default for Drill Sets and Match Sims.
- **Email notification hooks** (`lib/emailNotifications.ts`): typed `onAllRingsClosed`, `onCycleTestReminder` and `onSquadInvite` triggers that currently log a structured envelope. Register a sender with `setNotificationSender()` (see the file header for wiring a server-side Gmail route).

Existing Supabase projects: re-run `supabase/schema.sql` once to add `study_sessions.focus_lock` / `distraction_count` and the Focus Lock term in the leaderboard. It is safe to re-run.

---

## Architecture

```
app/
  (app)/layout.tsx            App shell (providers, dock/sidebar, overlays)
  (app)/{today,train,plan,wellness,squads}/page.tsx
  auth/callback/route.ts      PKCE / token-hash exchange → session cookie
  login/page.tsx              Email OTP + magic link, access codes, demo entry
  layout.tsx · globals.css    Fonts, PWA metadata, theme tokens (Tailwind v4)
components/
  shell/                      AppShell, Navigation (dock + sidebar), Settings, PageHeader, Splash
  rings/ActivityRings.tsx     Animated SVG stroke-dashoffset rings (+ overachievement lap)
  today/ train/ plan/ wellness/ squads/ onboarding/ auth/
  ui/                         Button, Card, Sheet (bottom sheet ↔ drawer), Segmented, Chip, …
hooks/
  useAmbientSound.ts          Web Audio synthesis engine
  useNow · useWakeLock · useMediaQuery
lib/
  types.ts · constants.ts     Domain model and scoring constants
  syllabus.ts                 IGCSE chapter/sub-topic trees + paper templates
  scheduler.ts                Cycle Test spaced-repetition planner + SM-2-style review intervals
  metrics.ts · queue.ts       Rings, XP, cap, streaks, heatmap, taper, clashes, training queue
  seed.ts                     Deterministic demo data (runs the real scheduler)
  data/                       Repository interface: localStorage (demo) and Supabase (cloud)
  squads/                     Squad service: Supabase Realtime, plus a simulated demo squad
  state/                      StudyFitProvider (store + metrics), SquadProvider (presence/feed)
  focusLock.ts                Fullscreen + leave-tracking helpers for Focus Lock
  emailNotifications.ts       Typed notification event hooks (Gmail-ready)
  bootScript.ts               Pre-paint theme + legacy storage migration
utils/
  instagramShare.ts           1080×1920 story card renderer + share/download
  supabase/                   Browser client, server client, middleware session refresh
supabase/schema.sql           Tables, RLS, RPCs, leaderboard function, realtime
```

**Data flow:** UI actions mutate the store optimistically → the repository mirrors each change (Supabase rows under RLS, or a localStorage snapshot in demo mode). The focus timer and pending debrief are persisted separately, so a refresh mid-workout never loses a session.

**Cycle Test scheduler:** study days run from today to the day before the test, minus rest days, with the last day reserved for a light recap. Each topic gets a rep ladder sized by mastery (red: learn → drill +1d → recall +3d → recall +6d; amber: recall → drill +2d → recall +5d; green: drill). Weak topics start first for the widest spacing, and subjects interleave. Ladders compress to fit short windows, and drills shrink to 25-minute mini sets before a rep is dropped. A 90-minute Match Sim is reserved about three days out when time allows. Any shortfall is reported with a concrete fix ("add about 15 min/day").

## Stack

Next.js 15 App Router + React 19 (no 15-only APIs, e.g. `await cookies()` also works on 14, so it runs on Next 14 + React 18 too) · TypeScript (strict) · Tailwind CSS v4 · Framer Motion 12 · Lucide · Supabase (`@supabase/supabase-js`, `@supabase/ssr`).

StudyFit is an independent study tool and is not affiliated with Cambridge University Press & Assessment. Sample exam dates in demo mode are illustrative, so always copy dates from your official timetable.
