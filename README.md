# Sky Concierge 🌌

> Never miss a light in the sky again.

📱 **[Get the Android app (APK)](https://github.com/Abhinandan789/sky-concierge/releases/latest/download/sky-concierge.apk)**
· [how to install](#download-the-apk)

Sky Concierge computes **what's worth looking at tonight** — ISS passes, aurora
activity, meteor showers and the best dark-sky window — for your exact
coordinates, and emails you before something good happens.

A notification-first astronomy web app: instead of another heavy planetarium
map, it's a lightweight "sky concierge" that tells you _when to look up_.

## Features

- **Tonight's Brief** — the page opens with your place and tonight's verdict,
  then the full brief computed for any lat/lon:
  - **Satellite passes** with a **tracker picker** (ISS, Tiangong, Hubble,
    NOAA 19, Terra, Aqua, or any custom NORAD id — up to 4 at once): next
    passes with rise/set times, max elevation, azimuth and duration,
    predicted with SGP4 propagation (satellite.js) from live CelesTrak TLEs.
    Passes use one visibility rule everywhere (page, share card, alerts):
    above your horizon **and** lit by the sun **and** a dark sky at your
    spot. Daylight and shadowed passes are labelled, never recommended. The
    "Next good pass" also draws a compass sky arc (azimuth across, elevation
    up) so the path is visible at a glance.
    The selection lives in the URL (`?sat=25544,48274`) and the brief
    recomputes for it — and the **same selection carries into alert emails**
    when you subscribe (each subscriber stores their own NORAD ids; empty =
    the server-configured set `ISS_NORAD_IDS`).
  - **Aurora**: peak predicted Kp for the next 12 hours from NOAA SWPC, with a
    level badge and viewing-latitude hint.
  - **Meteor showers**: countdown to every major shower peak.
  - **Sky darkness**: pick your own sky — City (Bortle 8), Suburb (6), Rural
    (4) or Dark site (2) — via `?bortle=`. The verdict uses it, and the card
    shows the naked-eye limiting magnitude. Tonight's haze and PM2.5/AQI come
    from Open-Meteo's air-quality API, because winter haze hides faint stars
    more than moonlight does.
  - **Sky conditions**: tonight's cloud-cover forecast from Open-Meteo (free,
    no API key) — a Clear / Partly cloudy / Cloudy badge and meter in the
    brief, an hourly cloud haze overlaid on the night timeline, and a cloud
    tint + badge on the radar. The forecast covers three days; when fewer than
    three hours fall inside tonight the timeline says the forecast is too short
    instead of quoting a confident number.
  - **Stays fresh**: an open page recomputes every 10 minutes while the tab is
    visible, so pass times and cloud cover stay close to what is on screen.
  - **Moon & best viewing window**: phase, illumination, rise/set, and the
    longest moon-free window tonight (SunCalc) — "moonless night ✨" when the
    skies stay dark.
  - **Planets tonight**: Venus, Jupiter, Saturn and Mars — rise/set, peak
    altitude, visual magnitude and direction for your coordinates
    (astronomy-engine, all local math), plus **moon-planet conjunctions**
    when the Moon passes within 8° of a bright planet tonight.
  - **Tonight at a glance** — a night timeline: astronomical dusk → dawn
    (sun 18° below the horizon, not sunset) with the
    moon's up/down periods, hourly cloud-cover haze, pass markers,
    moonrise/set ticks and a "now" cursor.
  - **Live sky radar** — a custom canvas map (no map tiles) centered on your
    location, plotting each tracked satellite's live position and ground
    track (past 30 min dim, next 90 min bright) with range rings, the
    horizon circle, and a cloud-cover haze. The **Moon's sub-point** (where it
    is directly overhead) and its sweeping ground track are overlaid too. TLEs
    come from the same cache as the brief and are propagated in the browser,
    so the map animates in real time.
  - **3D sky globe** — a WebGL globe (three.js) with the night-lights Earth
    texture, starfield, live satellite blips and ground tracks. The globe
    rotates at Earth's **real sidereal rate**, so you see the planet
    genuinely revolve beneath the satellites. **Click a satellite and the
    camera swings to follow it** as it orbits; the Moon's sub-point (white
    ring) rides the surface too. Drag to orbit, scroll to zoom; lazy-loaded
    and togglable next to the radar.
  - All times render in **the location's timezone** (derived from lat/lon),
    not the server's.
- **Location-aware** — "Use my location" button, `?lat=&lon=` in the URL, and
  your last location is remembered between visits.
  - **Calendar export** — `Add visible passes to your calendar (.ics)` on the
    pass panel; every event is a real, naked-eye pass with a 10-minute alarm.
  - **Alert subscriptions** — pick events + email + satellites, stored in
    Postgres (SQLite-compatible SQL, hosted or in-memory):
  - **Per-subscriber satellites**: choose which NORAD ids to be alerted
    about (pre-filled from the tracker picker); pass alerts are computed
    for exactly that set.
  - **Double opt-in**: with a real email sender configured, a confirmation
    email is sent first; unconfirmed addresses never receive alerts.
  - **One-click unsubscribe** link in every email.
  - **Push notifications** (PWA): browser alerts for the same events — no
    email needed. Requires VAPID keys (see below).
  - **Weekly digest** — `pnpm check:alerts --digest` emails a "sky highlights
    of the week" summary, at most once per ISO week.
- **Alert engine** — `pnpm check:alerts` evaluates every subscription and
  emails due alerts via **Resend** (falls back to console without an API key).
  Dedup is atomic via a SQL unique index — overlapping runs never double-send.
  Alerts follow the sky: no satellite-pass email on a solidly overcast night
  (80% cloud or more), and aurora alerts only go to latitudes the Kp forecast
  can actually reach. Shower and aurora emails carry the night's cloud
  forecast, so a peak night is not oversold.
- **Hardened by default** — upstream TLE/Kp data is TTL-cached (CelesTrak and
  NOAA aren't hit on every page load), the two live fetches run in parallel,
  API routes are rate-limited, and security headers (incl. CSP) are applied
  to every response.
- Graceful degradation — each data source fails independently.

## Android app

The phone app lives in `mobile/` — an Expo (React Native) app that does all the
sky maths on the device, so the tabs keep working without the web server. The
server is still used for email, cron and push. Tabs: **Tonight**, **Passes**,
**Tracker** (live radar), **Alerts** and **Settings**.

### Phone alerts (push)

The **Alerts** tab turns on push notifications on the phone for satellite
passes, aurora and meteor showers. The same server check that sends alert
emails and browser push also sends phone push every 15 minutes. It uses
the same rules: a visible pass about an hour ahead, aurora at your latitude,
a shower up to three days before its peak. One alert per event per day.

Phone push uses Firebase Cloud Messaging (FCM). Two settings turn it on:

1. **Build the APK with Firebase.** Create a free Firebase project, add an
   Android app with package `app.skyconcierge`, and download
   `google-services.json`. Add its contents as the GitHub Actions secret
   `GOOGLE_SERVICES_JSON`. Without it the APK still builds, but the Alerts
   tab cannot get a push token.
2. **Give the server a service account key.** In Firebase Console → Project
   settings → Service accounts → _Generate new private key_. Paste the JSON
   into the `FCM_SERVICE_ACCOUNT_JSON` env var on the server (or its base64
   form). Redeploy. Without it, phone push is skipped and web push keeps
   working.

Notifications use the Android channel `alerts`. A tap opens **Passes** for a
satellite pass alert, or **Tonight** for aurora and shower alerts.

### Download the APK

**[Download the newest APK](https://github.com/Abhinandan789/sky-concierge/releases/latest/download/sky-concierge.apk)**
— about 100 MB, and no GitHub login is needed.

1. Tap the link on the phone, or download it on a computer and copy the file.
2. Tap the file on the phone.
3. Allow installs from that app if Android asks.

The link always gives the newest build under the same file name, so an update
is the same link again. Every APK from this repo carries the same release key:
a new APK installs over the old one and keeps your settings. The very first
test APK used a different key — uninstall that one once.

Where the file lives in GitHub:

- **Releases** → _Android app (APK)_ holds the download. The tag is
  `android-latest`.
- It is **not** in Packages: no package is published. The build runs on GitHub
  Actions, so each run also keeps the APK as a run artifact for 90 days
  (Actions → **android apk** → run → **Artifacts**).

Every APK from this repo is signed with the release key. The key is not in the
repo: it lives in four repository secrets (`ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).

### Build the APK yourself

Actions → **android apk** → **Run workflow**. The job runs `expo prebuild` in
`mobile/`, adds the signing key, runs `./gradlew assembleRelease` and uploads
the APK. Without the four secrets it still builds, but with the debug key —
that build installs once and cannot update a release-signed app.

To publish a new build on the download link, replace the file on the release:

```bash
gh run download -n sky-concierge-apk --repo Abhinandan789/sky-concierge
mv sky-concierge-apk/app-release.apk sky-concierge.apk
gh release upload android-latest sky-concierge.apk --clobber
```

## Tech stack

- **Next.js 16** (App Router) + **TypeScript** (strict) + **Tailwind CSS v4**
- **Postgres** — persistent and serverless-friendly. Production reads
  `DATABASE_URL` (e.g. a free Neon database via one-click Vercel integration);
  when it's unset the app runs on an in-memory Postgres (PGlite) so local dev
  and tests need zero setup. The schema is idempotent (`CREATE TABLE IF NOT
EXISTS` plus `ADD COLUMN IF NOT EXISTS` for pre-existing databases) — no
  migrations CLI.
- **satellite.js** (SGP4 propagation), **SunCalc** (moon/sun), **tz-lookup**
  (location timezones), **astronomy-engine** (planets & conjunctions),
  **three.js** (3D globe), **web-push** (Web Push / VAPID), **CelesTrak**
  (TLEs), **NOAA SWPC** (Kp forecast), **Open-Meteo** (cloud cover),
  **Resend** (email), **Vitest** (tests)

## Quick start

Requirements: Node.js 24+, pnpm 11+.

```bash
pnpm install
pnpm dev        # http://localhost:3000 (3001 if 3000 is busy)
```

No database setup step for local dev — with `DATABASE_URL` unset the app runs
on an ephemeral in-memory Postgres (data resets on restart; that's fine for a
demo). Open the app, hit **Use my location**, and the verdict at the top
follows your spot.

### Real email alerts

Three providers are supported. **Gmail SMTP is the no-domain, no-approval
option** — it sends from your own Gmail to any address, immediately:

```bash
cp .env.example .env.local
# 1. Google Account → Security → turn ON 2-Step Verification
# 2. Google Account → Security → App passwords → create one for "Sky Concierge"
# 3. In .env.local set:
#    GMAIL_USER="you@gmail.com"
#    GMAIL_APP_PASSWORD="16-character app password"
pnpm check:alerts     # emails due alerts; console fallback without a key
```

**Brevo** (`BREVO_API_KEY` from brevo.com, free 300 emails/day, no domain):
verify a sender address you own in Settings → Senders, and set `BREVO_FROM`.
Note new free accounts are gated until Brevo activates them (watch the account
inbox for the activation email, or contact contact@brevo.com).

**Resend** (`RESEND_API_KEY` from https://resend.com/api-keys): the free test
sender `onboarding@resend.dev` can only deliver to _your own account email_ —
sending to other recipients requires a verified domain (resend.com/domains).

When any sender (`GMAIL_USER`+`GMAIL_APP_PASSWORD`, `BREVO_API_KEY` or
`RESEND_API_KEY`) is configured, new signups must confirm their email first
(the confirmation link is emailed to them). Without one, signups are active
immediately and alerts print to the console.

Confirmation emails are sent as styled HTML (dark space theme) with the plain
text body as a fallback. Emails from a fresh Gmail address with no custom
domain can land in **Spam/Promotions** — the subscribe screen already tells
visitors to check there, and adding the sender to contacts improves
deliverability. A verified domain on the sending side (Gmail via Google
Workspace, or Brevo/Resend) removes most of that risk.

### Push notifications

```bash
pnpm exec web-push generate-vapid-keys
# copy VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY into .env.local, set VAPID_SUBJECT
```

With keys configured, the "Push notifications" toggle appears on the site and
the alert engine dispatches matching browser notifications alongside emails.
Without keys, push is silently skipped.

### Weekly digest

```bash
pnpm check:alerts --digest   # weekly highlights email, deduped per ISO week
```

### Scheduled alert checks (cron)

Timely alerts need a run every few minutes, but **Vercel Hobby allows only
daily crons** — a `*/15 * * * *` entry in `vercel.json` fails the deploy. So the
frequent runs come from a scheduler, and Vercel keeps two daily fallbacks:

| Scheduler      | Schedule         | What it does              |
| -------------- | ---------------- | ------------------------- |
| GitHub Actions | every 15 min     | `GET /api/cron/alerts`    |
| Vercel Cron    | daily, 16:00 UTC | same route, safety net    |
| Vercel Cron    | daily, 18:00 UTC | `?digest=1` weekly digest |

`vercel.json` holds only the two daily entries, so the project deploys on
Hobby. It needs no extra env var.

**GitHub Actions (`.github/workflows/alert-cron.yml`)** calls the deployed
route every 15 minutes. Set two repository settings before it works:

- **Variable** `SITE_URL` — `https://your-deployment.vercel.app`
  (Settings → Secrets and variables → Actions → Variables)
- **Secret** `CRON_SECRET` — the same value as the app's `CRON_SECRET`

You can also run it by hand: Actions → **alert-cron** → Run workflow. Tick
`digest` to send the weekly digest at the same time.

GitHub delays scheduled runs by a few minutes at busy times, and it turns a
schedule off after 60 days with no repository commits. Any other free
scheduler (for example cron-job.org) can call the same URL instead:
`{SITE_URL}/api/cron/alerts?secret=…`.

Every scheduler path is safe to run often. The per-(subscription, event, day)
log dedup makes overlapping runs harmless, and the digest dedups per ISO week.
The engine also never emails a pass that is invisible from the subscriber's
location, so a late run cannot send a stale alert.

Set `CRON_SECRET` in the deployment too. Vercel sends it as
`Authorization: Bearer` on every cron invocation; the route also accepts
`?secret=` for manual runs. Without a secret (local dev) the route is open.

```bash
curl "http://localhost:3000/api/cron/alerts?secret=…"
```

### Delivery tracking (webhook)

Point a Resend webhook (Settings → Webhooks → Add endpoint) at
`{SITE_URL}/api/webhooks/resend`, subscribe to `email.delivered` +
`email.bounced`, and paste its signing secret into `RESEND_WEBHOOK_SECRET`.
Every event is logged to the `email_events` table; permanent bounces (and
spam complaints) mark the subscription as failed and disable it, so the alert
engine stops emailing a dead address. Signatures are HMAC-verified when the
secret is set (dev accepts unsigned requests).

## Scripts

| Script              | Description                                                         |
| ------------------- | ------------------------------------------------------------------- |
| `pnpm dev`          | Dev server                                                          |
| `pnpm build`        | Production build                                                    |
| `pnpm typecheck`    | TypeScript check (no emit)                                          |
| `pnpm lint`         | ESLint                                                              |
| `pnpm test`         | Vitest (sky math, moon, alerts, digest, db, API routes, rate limit) |
| `pnpm check:alerts` | Run the alert engine once (`--digest` for the weekly digest)        |

## Architecture

```
src/
  app/            Pages and API routes
    api/sky/brief           GET  tonight's brief for ?lat=&lon=&norad=&bortle=
    api/sky/tles            GET  TLEs for the live radar (?norad=)
    api/sky/clouds          GET  tonight's cloud summary for the radar
    api/sky/moon            GET  moon sub-point + ground track (globe/radar)
    api/sky/calendar        GET  visible passes as an .ics calendar file
    api/subscriptions       POST create (double opt-in) / verify / unsubscribe
    api/push-subscriptions  POST/DELETE browser push registrations
    api/push/public-key     GET  VAPID public key for the browser
    api/device-push         POST/DELETE phone push registrations
    verify, unsubscribe     Confirmation / unsubscribe landing pages
    manifest.ts             PWA manifest
  components/     UI (starfield, brief cards, night timeline, live sky radar,
                  3D sky globe, radar/globe toggle, subscribe form, push
                  toggle, locate + remembered-location)
  services/
    sky/          Pure sky math & data: TLE fetch (TTL-cached), pass
                  prediction, aurora, cloud cover (TTL-cached), planets &
                  conjunctions, meteor shower calendar, moon & viewing
                  window, brief (parallel, cached fetches)
    alerts/       Alert engine: due-alert logic + pluggable sender
                  (Resend email, console fallback), Web Push dispatch,
                  FCM phone push dispatch, weekly digest
  lib/db/         Postgres data layer (pg adapter + in-memory PGlite), TTL cache, rate limiter, logger, api
                  envelope, satellite-map math, helpers
  config/         App constants

public/sw.js      Service worker (push notifications)
scripts/          check-alerts CLI
```

Key design choices:

- **Zero-friction setup**: no ORM, no migrations, no required env vars. The
  entire persistence layer is `src/lib/db/` — a few tables, atomic dedup via
  `ON CONFLICT DO NOTHING`, and idempotent column additions so old databases
  upgrade themselves on startup.
- **Deterministic & testable**: pass prediction, Kp parsing, the shower
  calendar and moon math take an injectable clock and are unit-tested; the
  alert engine's decision logic is a pure function with integration tests
  for dispatch + dedup against an in-memory database; API routes have
  handler-level tests for validation, envelopes, opt-in flow and rate limits.
- **Location-correct times**: every rendered/emailed time is formatted in the
  observer's IANA timezone (`tz-lookup` from lat/lon) — a stargazer in Tokyo
  sees Tokyo time.
- **Consistent API envelope**: `{ success, data }` / `{ success, error }` on
  every route.
- **No secrets in the repo**: `.env*` + `data/` are gitignored.

## Data sources

| Source     | Used for                                 | Endpoint                               |
| ---------- | ---------------------------------------- | -------------------------------------- |
| CelesTrak  | Satellite TLEs (TTL-cached)              | `gp.php?CATNR=25544`                   |
| NOAA SWPC  | Planetary K-index forecast (TTL-cached)  | `noaa-planetary-k-index-forecast.json` |
| Open-Meteo | Cloud cover (TTL-cached, no API key)     | `api.open-meteo.com/v1/forecast`       |
| Open-Meteo | Haze / PM2.5 / AQI (TTL-cached)          | `air-quality-api.open-meteo.com`       |
| astronomy- | Planet rise/set, magnitude, conjunctions | (local computation)                    |
| engine     |                                          |                                        |
| SunCalc    | Moon phase, rise/set, dark windows       | (local computation)                    |
| Resend     | Alert emails                             | `api.resend.com/emails`                |

## Roadmap

- [x] Real email sender (Resend) + cron-ready `check:alerts`
- [x] Moon phase + best-viewing-window card
- [x] Location timezone rendering (no more UTC-itis)
- [x] Upstream caching + parallel fetches
- [x] Double opt-in + one-click unsubscribe
- [x] Push notifications (PWA, VAPID)
- [x] Weekly digest email
- [x] Rate limiting + security headers
- [x] Satellite picker UI (multiple NORAD IDs)
- [x] Live sky radar (custom canvas ground-track map)
- [x] 3D sky globe (three.js, real sidereal rotation)
- [x] Cloud-cover forecast (Open-Meteo) — brief badge, timeline + radar overlay
- [x] Planets & moon-planet conjunctions (astronomy-engine)
- [x] Camera follow on the globe (click a satellite, it stays centered)
- [x] Moon sub-point + ground track overlay (globe + radar)
- [x] Per-subscriber satellite selections in alert emails
- [x] Deployment (Vercel) + cron for the alert engine
- [x] Delivery tracking — Resend webhook marks bounced addresses as failed
- [x] Daylight + shadow + dark-sky visibility rule, used by page, card and alerts
- [x] Sky darkness (Bortle class) and overnight haze/AQI in the verdict
- [x] Compass sky arc for the next visible pass
- [x] Calendar export (.ics) for visible passes
- [x] Globe error fallback to the 2D radar
- [x] Astronomical dusk/dawn labels and exact Moon rise/set times
- [x] Night window taken from the observer's timezone (no more day-old "tonight")
- [x] Verdict scores meteor-shower peaks and only counts passes inside tonight
- [x] Weather-aware alerts: skip overcast passes, gate aurora by latitude
- [x] Self-refreshing brief (10-minute auto-refresh while the tab is visible)
- [x] Android app — on-device sky maths, live radar, signed APK from Actions
