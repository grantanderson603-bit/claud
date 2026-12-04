# Kept

Kept is your personal notes app: notes, collections, pins, tabs and split view, version history, templates,
search, Markdown and Mem-export import, ZIP export — stored on your device first and synced to **your own
Supabase project**. This folder is **phase 1** (the core notes app). AI features (Chat, Heads Up, Clean Up,
Voice Mode, Deep Search) arrive in phase 2; their buttons are already in place and say so when pressed.

## Run it on your computer

You need Node.js 20 or newer.

```bash
npm install
npm run build          # makes the finished site in the "out" folder
npm run serve          # serves "out" at http://localhost:3210  (any static web server works, e.g. npx serve out)
```

Opening `out/index.html` straight from the disk won't work — serve the folder.
While working on the code you can also use `npm run dev` (http://localhost:3000).

Without Supabase settings, Kept opens a **setup screen** that names the missing settings. From there you can
choose **"Use Kept on this device only"**: real notes, kept in this browser, no syncing.

## Connect your Supabase project (sync + sign-in)

1. **Create the tables.** In Supabase, open **SQL Editor**, paste everything in
   `supabase/migrations/0001_init.sql`, and press **Run**. It creates every table (with Row Level Security, so
   each person only ever sees their own rows), the `pgvector` extension used later, and a private
   `attachments` storage bucket for images and files.
2. **Turn on email sign-in.** Supabase → **Authentication → Providers → Email** (magic links are on by default).
   Under **Authentication → URL Configuration**, add your site address (for example `https://kept.vercel.app`
   and `http://localhost:3210`) to **Redirect URLs**.
3. **Add the settings.** Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` — Supabase → Project Settings → API → *Project URL*
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — same page, *anon public* key
   - `SUPABASE_SERVICE_ROLE_KEY` — same page, *service_role* key (server only; not used until phase 3, never put it in the browser)
4. Rebuild (`npm run build`). Kept now asks for your email and sends a sign-in link.

Optional: the migration includes `kept_purge_trash()`. With the `pg_cron` extension enabled you can schedule it
daily (instructions are in the SQL file). Kept also clears 30-day-old Trash every time it opens.

## AI key (phase 2)

Phase 2 will use the **Vercel AI Gateway** with one key, `AI_GATEWAY_API_KEY`. Create it in your Vercel
dashboard under **AI Gateway → API Keys** and add it to `.env.local` and to Vercel. Phase 1 does not use it.

## Deploy on Vercel

1. Push this repository to GitHub and import it in Vercel.
2. Set **Root Directory** to `kept/app`.
3. Add the environment variables from step 3 above (Production and Preview).
4. Deploy. Vercel runs `npm run build` and serves the `out` folder.
5. Add the Vercel address to Supabase's Redirect URLs (step 2 above).

> Phase 1 is a static site (`output: 'export'` in `next.config.mjs`). Phase 2 adds server routes for AI, so
> that line will be removed then and Vercel will run Kept as a normal Next.js app.

## Install it like an app

- **iPhone:** open the site in Safari → Share → **Add to Home Screen**.
- **Mac (Chrome/Edge):** the install icon in the address bar, or menu → **Install Kept**.
Kept keeps working offline; changes wait and sync when you're back online (the profile menu shows
"Up to date" or "N changes waiting").

## Checks

```bash
npm run lint
npm run typecheck
npm test               # unit tests (Vitest + fake IndexedDB)
npm run build && npm run test:e2e   # end-to-end (Playwright, desktop 1440px and iPhone), serves "out" itself
```

`test:e2e` uses the Chrome at `/usr/bin/google-chrome`; set `PLAYWRIGHT_CHROME` to point somewhere else.

## How it's put together

- `src/lib/repo/NotesRepository.ts` — every read and write goes through this interface.
  `dexieRepository.ts` is the IndexedDB implementation; each change is also queued for sync.
- `src/lib/sync/` — the sync engine (push queued changes, pull other devices' changes, last writer wins per
  note, and the losing text is saved as a version so nothing is lost) and the Supabase adapter.
- `src/lib/ai/AiService.ts` — the interface phase 2 implements. Phase 1 ships an implementation that refuses
  clearly instead of faking answers.
- `src/lib/importExport.ts` — Markdown/text import, Mem export ZIP import (notes/, collections/, attachments/,
  export-report.md, transcripts) and ZIP export in the same layout.
- `src/lib/shortcuts.ts` — the full keyboard-shortcut table (Mac and Windows, with web variants). Press
  ⌘/ (Ctrl+/) in the app to see it.
- `src/components/` — the screens; `src/state/` — tabs/panes (saved across reloads) and dialogs.
