# Anderson Family · Myrtle Beach 2026

A shared, mobile-first trip dashboard for four people at **Island Vista Resort**,
6000 N Ocean Blvd, Myrtle Beach SC — **Mon Aug 17 → Sun Aug 23, 2026** (checkout 11:00 AM).

Built to be used one-handed, on an iPhone, in direct sunlight, possibly with one bar of signal.
All reference data is bundled into the app, so the Resort, Spa and Golf Cart screens work with no
connection at all.

- **Today** — live ET clock, countdown to checkout, real-time "Open Now" badges computed from the
  posted resort hours, today's schedule, tonight's recommendation, pool-towel exposure.
- **Plan** — day-by-day itinerary Aug 17–23, add/edit/delete events with time, place, notes and who's in.
- **Lists** — shared tasks, packing list and notes board.
- **Resort** — every piece of printed resort information, searchable, offline.
- **Explore** — restaurants, live music, sports and activities filtered by category and distance.
- **Golf Cart** — rules, a live "legal to drive right now" window computed from real sunrise/sunset,
  and rental companies with click-to-call.
- **Export** — one-tap `.ics` per event, per day, or the whole trip, plus a subscribable `webcal://`
  feed and Google Calendar links.

---

## 1. Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

```bash
npm run build        # regenerates the baseline .ics, then builds to dist/
npm run preview      # serve the production build locally
npm run gen:ics      # regenerate public/anderson-myrtle-beach-2026.ics
npm run gen:icons    # regenerate the PWA icons (no image deps — raw PNG encoder)
```

With no environment variables set, the app runs in **single-device mode** against `localStorage`
and labels itself "This device only" in the header. Everything else works.

---

## 2. File tree

```
.
├── index.html
├── package.json
├── vite.config.js  tailwind.config.js  postcss.config.js
├── vercel.json  netlify.toml  .env.example
├── api/                              # serverless functions (Vercel)
│   ├── _calendar.js                  # shared feed builder (baseline + live shared edits)
│   ├── feed.js                       # GET /api/feed.ics  → live calendar
│   └── sms.js                        # GET/POST /api/sms  → Twilio, off unless configured
├── netlify/functions/                # same two endpoints for Netlify
│   ├── feed.js
│   └── sms.js
├── scripts/
│   ├── generate-ics.mjs              # writes + validates the pre-generated itinerary
│   └── generate-icons.mjs            # hand-rolled PNG encoder for the PWA icons
├── supabase/schema.sql               # one table + RLS policies
├── public/
│   ├── manifest.webmanifest          # add-to-home-screen
│   ├── sw.js                         # offline service worker
│   ├── anderson-myrtle-beach-2026.ics# pre-generated baseline itinerary
│   └── icons/                        # generated PNGs
└── src/
    ├── main.jsx  App.jsx  index.css
    ├── data/                         # source of truth — pure data, no framework
    │   ├── trip.js                   # dates, property, phones, roster
    │   ├── resort.js                 # dining hours, events, pest control, towels, wifi, checkout…
    │   ├── itinerary.js              # baseline events + seed tasks/notes
    │   ├── spa.js                    # full spa menu + policies
    │   ├── golf.js                   # cart rules, rentals, action items
    │   └── explore.js                # local restaurants, music, sports, activities
    ├── lib/
    │   ├── time.js                   # America/New_York wall-clock helpers
    │   ├── hours.js                  # "Open Now" state machine
    │   ├── sun.js                    # NOAA sunrise/sunset → golf cart legal window
    │   ├── ics.js                    # RFC 5545 generation (browser + Node + serverless)
    │   ├── gcal.js                   # Google Calendar template URLs
    │   ├── doc.js                    # shared document, per-entity merge, tombstones
    │   ├── sync.js                   # Supabase REST client (fetch only, no SDK)
    │   └── recommend.js              # "tonight's recommendation" per day
    ├── store/TripStore.jsx           # React context: state, persistence, sync loop
    ├── components/                   # ui.jsx, TabBar, EventCard, EventEditor
    └── views/                        # Today, Itinerary, Lists, Resort, Explore,
                                      # GolfCart, Spa, Towels, Export, Settings
```

---

## 3. How each family member subscribes their iPhone

This is the part that matters. Do it once per phone and every future edit shows up automatically.

**The subscribe path (recommended — stays in sync):**

1. Open the deployed app in **Safari** on the iPhone (not Chrome — Safari hands `webcal://` to the
   system calendar).
2. Tap **Plan → Calendar export & subscribe** (or go straight to `/#/export`).
3. Tap **“ Subscribe on this iPhone.”**
4. iOS shows *“Subscribing to Calendar”* with the feed URL → tap **Subscribe**, then **Done**.
5. Open Apple Calendar. “Anderson Family 2026 Myrtle Beach Trip” is now a calendar on that phone.

To change how often it refreshes: **Settings → Calendar → Accounts → Subscribed Calendars →
Anderson Family 2026 → Fetch New Data → Every Hour** (or pull-to-refresh in the Calendar app).

The feed URL is `https://<your-deployment>/api/feed.ics`, served as `webcal://<your-deployment>/api/feed.ics`.
Both are copyable from the Export screen.

**The one-time file path (no sync, works anywhere):**

1. Export screen → **Download full trip**, or open `/anderson-myrtle-beach-2026.ics`.
2. iOS opens it directly in Calendar → **Add All**.
3. Individual events have their own **Add to Calendar** button on the Today and Plan screens, and
   each day has its own `.ics` on the Export screen.

**Google Calendar (for the one family member who uses it):**

- Live feed: Export screen → **Add the live feed by URL**, or in Google Calendar on the web:
  *Other calendars → + → From URL* → paste the `https://…/api/feed.ics` link. Google refreshes
  external feeds on its own schedule, often several hours — it will lag Apple.
- Single events: every event card has a **Google** button that opens a pre-filled event.

**Install it like an app:** Safari → Share → **Add to Home Screen**. It then opens full-screen,
keeps working offline, and has its own icon.

All calendar entries are emitted with `TZID=America/New_York` and a matching `VTIMEZONE` block, so
times stay correct even on a phone still set to another timezone.

---

## 4. Sharing state across four phones (Supabase, free tier)

Five minutes, one table.

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query** → paste all of [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
3. **Project Settings → API** → copy the **Project URL** and the **anon public** key.
4. Set these environment variables (locally in `.env.local`, or in your host's dashboard):

   ```bash
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
   VITE_TRIP_ID=anderson-myrtle-2026

   # Same values without the VITE_ prefix, so the calendar feed can read live edits:
   SUPABASE_URL=https://xxxxxxxx.supabase.co
   SUPABASE_ANON_KEY=eyJhbGciOi...
   TRIP_ID=anderson-myrtle-2026
   ```

5. Redeploy. The header pill flips from “This device only” to **Synced**.

**How syncing behaves:** the whole trip is one JSON document. Each entity (event, task, note, towel)
carries its own `updatedAt`, and replicas merge per entity — so two people editing different things
at the same time both win. Deletes are tombstones. Clients poll every 8 seconds while the app is in
the foreground and push changes ~1 second after you stop typing. Offline edits are kept in
`localStorage` and pushed when the connection returns.

**Security note:** the anon key with the included row-level-security policies can read and write
exactly one row and nothing else in the project. That is the appropriate trade-off for a private
family trip on an unguessable URL. If you want stronger, swap the policies for Supabase Auth and
require a signed-in session.

---

## 5. Deploying

### Vercel (recommended — the `/api` functions work as-is)

```bash
npm i -g vercel
vercel            # first deploy, accept the detected Vite settings
vercel --prod
```

Then add the environment variables from §4 under **Project → Settings → Environment Variables** and
redeploy. `vercel.json` already rewrites `/api/feed.ics` → `/api/feed` so the subscribe URL ends in
`.ics`.

### Netlify

```bash
npm i -g netlify-cli
netlify deploy --build
netlify deploy --build --prod
```

`netlify.toml` publishes `dist/`, bundles `netlify/functions/`, and redirects `/api/feed.ics` and
`/api/sms` onto the functions. Set the same environment variables under **Site settings →
Environment variables**.

### Static-only hosting (GitHub Pages, S3…)

Everything works except the live `webcal://` feed and Twilio, because both need a server. Family
members can still use the one-time `.ics` downloads and per-event Google links, and the app will
still sync state through Supabase.

---

## 6. Optional: Twilio SMS

Off by default. `GET /api/sms` reports `{"enabled": false}` and the Export screen shows **Copy
message** and **Open Messages** (which hands the text to the phone's own Messages app — you pick
recipients and press send) instead of a send button. No fake sending, ever.

To turn it on:

1. Buy an SMS-capable number in the [Twilio console](https://console.twilio.com).
2. Set these server-side variables on your host (no `VITE_` prefix — they must never reach the browser):

   ```bash
   TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   TWILIO_FROM_NUMBER=+18435551234
   SMS_ALLOWED_NUMBERS=+18435550001,+18435550002   # optional allowlist, strongly recommended
   ```

3. Redeploy. The Export screen shows a **Twilio on** badge and a send form.

Costs money per message, requires a verified number, and in the US an unregistered long code may be
filtered by carriers (A2P 10DLC registration). The allowlist exists so a public URL cannot be used
to send texts to arbitrary numbers on your dime.

---

## 7. Data accuracy

Everything under "resort data" — dining hours, resort events, live music, the pest control notice,
housekeeping, pool towels, Wi-Fi, smoking policy, vending, checkout, amenities and the full spa menu
— is transcribed from the resort's own printed materials and is treated as source of truth.

Deliberately flagged as **unverified** inside the app, because it changes and I could not confirm it:

- **Pelicans first-pitch times.** The Aug 18–23 homestand vs the Fayetteville Woodpeckers and the
  Aug 22 promotion (Ed's Dinosaurs Live, Hawaiian shirts to the first 1,000 fans) are in the app;
  game times are shown as "TBD — verify" with a link to milb.com and the ticket line, rather than
  invented.
- **Kevin Shiels' set times** on the pool deck (Thu Aug 20 / Sat Aug 22) — the day is posted, the
  time is not.
- **Check-in time** on Aug 17 is the resort standard, labeled "Unconfirmed."
- **Restaurant and attraction hours** in Explore — each carries a "verify before you drive" note.
- **Distances** in Explore are approximate driving distances from 6000 N Ocean Blvd, for triage only.

Two conflicts are surfaced rather than hidden: the **Sunday Family Dinner Special** (5–8 PM Aug 23,
six hours after your 11 AM checkout) and the **End of Summer Bash** (Aug 29, six days after you
leave). Both appear in the app marked as conflict/missed and are deliberately excluded from the
calendar feed so nobody's phone reminds them about a party they cannot attend.

---

## 8. What is not implemented, and why

1. **Silent writes to Apple Calendar or Apple Reminders.** A web app cannot do this — there is no
   browser API for EventKit, and iOS does not expose one to Safari. Implemented instead: RFC 5545
   `.ics` generation (per event, per day, whole trip), a subscribable `webcal://` feed that keeps
   every phone updated, and Google Calendar template URLs. This is the complete set of options a
   browser actually has.
2. **The app sending SMS on its own.** Browsers cannot send SMS. Twilio integration is included
   behind environment variables and is disabled gracefully with a copy/hand-off fallback when no
   credentials are present (§6).
3. **True push notifications for the pest-control reminder.** iOS supports Web Push only for apps
   installed to the Home Screen, and delivery from a static deployment needs a push server and VAPID
   keys — out of scope for a free-tier trip app. Instead: the alert is pinned to the Today screen
   with a live countdown from the moment you open the app, a night-before (8 PM Aug 18) and
   morning-of reminder are separate calendar events, and the pest control event itself carries
   `VALARM` triggers at −12 h and −30 min, so a subscribed iPhone raises real system alerts.
4. **Live pool-towel balance from the resort's RFID system.** There is no guest-facing API. The
   towel counter is your own shared tally of towels out vs. returned with the running $15-per-towel
   exposure; the app says plainly that you should still confirm the folio at the front desk.
5. **Real-time sync via WebSockets.** Supabase Realtime would work, but 8-second polling with
   per-entity merge is simpler, has no extra dependency, survives flaky beach Wi-Fi, and is
   indistinguishable from realtime for four people.
6. **Family member names.** I do not know them. The roster seeds as *Grant, Guest 2, Guest 3,
   Guest 4* and is editable in **Settings** — the names propagate to every assignment across all
   phones.
7. **Live restaurant hours / ticket purchase / spa booking.** No free APIs exist for these venues.
   Every one is a tap-to-call `tel:` link with the phone numbers from the printed materials.

---

## 9. Design notes

- **Bright-sunlight legibility:** high-contrast palette locked to a light theme (`color-scheme: light`,
  no auto dark inversion), 15–17px minimum body text, 44px minimum tap targets, bottom tab bar within
  thumb reach, safe-area insets respected on notched iPhones.
- **Typography:** system serif (New York on iOS) for display headings against SF Text for body, with
  uppercase letterspaced eyebrows — the hierarchy comes from type, not from boxes and borders.
- **Palette:** deep navy `#08293D`, sea `#0E7C86`, foam `#7FD1C1`, sand `#F7F0E2`, coral `#E4572E`
  for anything that costs money or blocks your morning, dune gold `#C9A227` for resort perks.
- **Every phone number is a `tel:` link. Every address is a maps link.** No exceptions.
- **Offline:** reference data is compiled into the bundle and the service worker caches the shell,
  so Resort/Spa/Golf Cart/Explore work with zero signal.

Timezone handling is centralized in `src/lib/time.js`; nothing in the app calls `new Date()` for
display without going through an America/New_York conversion.
