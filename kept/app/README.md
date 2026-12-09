# Kept

Kept is your personal notes app: notes, collections, pins, tabs and split view, version history, templates,
search, Markdown and Mem-export import, ZIP export — stored on your device first and synced to **your own
Supabase project** — plus AI: **Chat** with your notes, **Deep Search**, **Heads Up**, **Clean Up**,
**Auto-organize**, **Voice Mode** and **PDF & image understanding**, through the **Vercel AI Gateway**.

This folder is phases 1 and 2. Capture from anywhere (phase 3) and sharing + the Mac app (phase 4) come next.

## Run it on your computer

You need Node.js 22 or newer.

```bash
npm install
npm run build          # makes the production build (.next)
npm start              # runs Kept at http://localhost:3210
```

Kept is now a normal Next.js server app (the AI routes under `src/app/api/ai/` hold the AI key), so it is
started with `npm start` rather than served as plain files. While working on the code use `npm run dev`
(http://localhost:3000).

Without Supabase settings, Kept opens a **setup screen** that names the missing settings. From there you can
choose **"Use Kept on this device only"**: real notes, kept in this browser, no syncing. AI features work in
that mode too (search embeddings are stored in the browser).

> Behind a company or sandbox proxy? `npm start`, `npm run dev` and `npm run test:ai-live` set
> `NODE_USE_ENV_PROXY=1`, which makes Node use your `HTTPS_PROXY` setting for AI calls. It does nothing
> when no proxy is set.

## Settings (`.env.local`, never commit real values)

Copy `.env.example` to `.env.local` and fill in:

| Setting | Where to find it | Used for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → *Project URL* | sync + sign-in |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page, *anon / publishable* key | sync + sign-in |
| `SUPABASE_SERVICE_ROLE_KEY` | same page, *service_role* key | phase 3 (server only, never in the browser) |
| `AI_GATEWAY_API_KEY` | Vercel → AI Gateway → API Keys | every AI feature |

If `AI_GATEWAY_API_KEY` is missing, the app still works for notes; every AI button explains that the key is
missing instead of guessing or showing fake results.

## Connect your Supabase project (sync + sign-in)

1. **Create the tables.** In Supabase open **SQL Editor** and run, in order:
   1. `supabase/migrations/0001_init.sql` — all tables with Row Level Security (each person only ever sees their
      own rows), the `pgvector` extension and a private `attachments` storage bucket.
   2. `supabase/migrations/0002_ai.sql` — phase 2: sync columns for search embeddings (`chunks`) and chat
      history (`chats`, `chat_messages`), plus a `match_chunks` search function.
2. **Turn on email sign-in.** Supabase → **Authentication → Providers → Email** (magic links are on by default).
   Under **Authentication → URL Configuration**, add your site address (for example `https://kept.vercel.app`
   and `http://localhost:3210`) to **Redirect URLs**.
3. Put the two `NEXT_PUBLIC_…` settings in `.env.local`, rebuild (`npm run build`) and start. Kept asks for your
   email and sends a sign-in link.

Optional: the first migration includes `kept_purge_trash()`. With the `pg_cron` extension enabled you can
schedule it daily (instructions are in the SQL file). Kept also clears 30-day-old Trash every time it opens.

## AI setup (Vercel AI Gateway)

1. In your Vercel dashboard open **AI Gateway → API Keys**, create a key, and put it in `.env.local` as
   `AI_GATEWAY_API_KEY` (and in Vercel → Project → Settings → Environment Variables).
2. Restart Kept. **Settings → AI** shows "Connected to the Vercel AI Gateway" and how many passages are indexed.

**Models (all in `src/lib/ai/config.ts`).** The defaults work on the gateway's **free tier** (checked live):

| Job | Model |
|---|---|
| Chat, image & PDF reading, voice transcription | `google/gemini-2.5-flash-lite` |
| Clean Up, Auto-organize | `meta/llama-4-scout` |
| Search embeddings (1536 dimensions, matches the `vector(1536)` column) | `google/gemini-embedding-001` |

The Chat model picker lists the free models first and also offers Claude Sonnet, GPT-5 and Gemini 2.5 Pro.
Those need AI Gateway credit; on the free tier Kept says: *"This model needs AI Gateway credit — add credit in
Vercel → AI Gateway, or pick a free model."* It never quietly switches to another model.

**What happens where.** Notes live on your device (and in Supabase). The AI routes only see what a feature sends:
the note being cleaned up, the recording being transcribed, the file being read, or — for Chat — the notes the
assistant asks to search and read. Chat's tools (search, read, create, edit, organize, trash) run in your browser
against your local notes, so Chat works the same in "this device only" mode. Edits by Chat, Clean Up and Voice
are saved as versions with a reason, so you can see and undo them in version history.

**Limits worth knowing**
- Images and PDFs are read in the background after you add them (badge: *Reading… → Understood*). PDFs: the
  first 100 pages in detail, a summary of the rest. Files up to 25 MB.
- On Vercel a request can carry about 4.5 MB, so files over 4 MB are read from Supabase Storage via a
  short-lived link — this needs sync set up. Without sync, such files show "set up Supabase sync to have this
  file understood".
- Voice Mode in the browser records your **microphone only** (not other people on a call coming through your
  speakers); the Mac app in phase 4 adds system audio.
- Offline: notes keep working; AI buttons say you're offline and indexing resumes when you're back.

## Deploy on Vercel

1. Push this repository to GitHub and import it in Vercel.
2. Set **Root Directory** to `kept/app` (framework: Next.js; Vercel runs `npm run build`).
3. Add the settings from the table above (Production and Preview).
4. Deploy, then add the Vercel address to Supabase's Redirect URLs.

## Install it like an app

- **iPhone:** open the site in Safari → Share → **Add to Home Screen**.
- **Mac (Chrome/Edge):** the install icon in the address bar, or menu → **Install Kept**.
Kept keeps working offline; changes wait and sync when you're back online (the profile menu shows
"Up to date" or "N changes waiting").

## Checks

```bash
npm run lint
npm run typecheck
npm test               # unit tests (Vitest + fake IndexedDB): data, sync, import/export, AI prompts, parsing, chat tools, indexing
npm run test:e2e       # builds a separate test copy (no Supabase keys) and runs Playwright, desktop 1440px + iPhone
npm run test:ai-live   # REAL AI Gateway calls with the free models (chat + citation, embeddings + Deep Search,
                       # Clean Up, Auto-organize, image OCR, PDF pages, voice transcription, credit message)
```

`test:ai-live` makes about 25 real calls. The free tier is rate-limited, so running it several times in a row can
fail with "The AI Gateway is busy or rate-limited right now" — wait a minute and run it again.

The end-to-end tests answer every `/api/ai/*` request with scripted responses (and start the server without
network access to the gateway), so they never spend AI credit. `test:e2e` uses the Chrome at
`/usr/bin/google-chrome`; set `PLAYWRIGHT_CHROME` to point somewhere else. Test fixtures (a receipt PNG, a two-page
PDF and a short spoken MP3) are in `tests/fixtures/`.

## How it's put together

- `src/lib/repo/NotesRepository.ts` — every read and write goes through this interface.
  `dexieRepository.ts` is the IndexedDB implementation; each change is also queued for sync.
- `src/lib/sync/` — the sync engine (push queued changes, pull other devices' changes, last writer wins per
  note, and the losing text is saved as a version so nothing is lost) and the Supabase adapter.
- `src/lib/ai/` — AI:
  - `config.ts` models and limits · `AiService.ts` the interface (`GatewayAiService` in `gatewayClient.ts`
    calls the routes; `UnconfiguredAiService` explains the missing key) · `server/handlers.ts` the gateway calls
    (AI SDK 7) behind `src/app/api/ai/*`.
  - `prompts.ts` / `parse.ts` prompt building and result parsing · `tools.ts` + `chatRunner.ts` Chat's tools and
    the step loop (≤ 50 notes per action, then "Would you like me to continue?") · `chunking.ts`, `indexer.ts`
    (understands files, embeds only what changed) and `semantic.ts` (Deep Search, Heads Up).
- `src/lib/importExport.ts` — Markdown/text import, Mem export ZIP import and ZIP export.
- `src/lib/shortcuts.ts` — the full keyboard-shortcut table (Mac and Windows, with web variants). Press
  ⌘/ (Ctrl+/) in the app to see it.
- `src/components/` — the screens (`ChatPanel`, `HeadsUpPanel`, `AiPanel` for Clean Up/Voice review);
  `src/state/` — tabs/panes, dialogs, chat.
