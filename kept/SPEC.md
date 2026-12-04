# Kept — product and build spec

Kept is a personal AI notes app that recreates the features of Mem (mem.ai), which shuts
down on January 15, 2027. The owner used Mem daily and wants every feature to keep working.

- Behaviour reference: `docs/mem-help/*.md` (Mem's own help center, saved verbatim).
  When this spec and the reference disagree on *behaviour*, follow the reference.
- **Do not copy Mem's name, logo, artwork or marketing text.** The product is "Kept".
  Its own brand: warm off-white background, deep navy text, one accent colour (choose
  one; not Mem's orange/blue), clean sans-serif. Capture verb: **"Keep it"** (Mem: "Mem it").
  The AI assistant is called **Kept** in the UI ("Tell or ask Kept something").

## Decisions already made by the owner

| Area | Decision |
|---|---|
| Platforms | Installable **web app (PWA)** first — works on Mac and on iPhone from the home screen; then a **Mac app** wrapper so Voice Mode can record call audio (system audio). |
| Data | Owner's own **Supabase** project: Postgres (+ `pgvector`), Auth, Storage, Realtime. Notes are **local-first** (IndexedDB) and sync to Supabase. |
| AI | **Vercel AI Gateway** via **AI SDK 7** (`ai` package). Use plain `"provider/model"` strings through the gateway (no provider-specific packages). One key: `AI_GATEWAY_API_KEY`. Check APIs in `node_modules/ai/docs/` before writing AI code. |
| Deploy | Vercel (the owner already uses it). |

## Stack

- **Next.js (App Router) + TypeScript (strict)**. The app root is `kept/app/` (this spec and `docs/` sit beside it; read them from `../`). Read
  `node_modules/next/dist/docs/` before writing Next.js code. Node.js runtime only (no `edge`).
- Editor: **Tiptap** (ProseMirror) with Markdown input rules, slash menu, `@` mentions, `#` collections, tables, task lists, images, file attachments.
- Local store: **Dexie** (IndexedDB). Sync engine pushes/pulls to Supabase; last-writer-wins per note with every write recorded as a version (so nothing is ever lost).
- Server: Next.js route handlers (`app/api/**`) for AI, ingestion (API, email, clipper), file processing.
- Tests: **Vitest** (unit, with `fake-indexeddb`) + **Playwright** (end-to-end, desktop 1440px and iPhone viewport). Chromium is pre-installed; don't run `playwright install`.
- All data access goes through a `NotesRepository` interface; all AI goes through an `AiService` interface. Tests may use an in-memory/IndexedDB repository and a scripted AI test double; **production code has no silent fallbacks** — if Supabase or the AI key is missing, show a clear setup screen that names the missing variable, never fake data.

## Environment variables (`.env.example`, never commit real values)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only),
`AI_GATEWAY_API_KEY`, `KEPT_INBOUND_EMAIL_SECRET` (phase 3), `KEPT_API_TOKEN_PEPPER` (phase 3).

## Data model (Supabase migrations in `supabase/migrations/`, RLS on every table)

- `notes` (id uuid, owner_id, title, content_json, content_md, created_at, updated_at, trashed_at, pinned_at, pin_order, source enum[typed,voice,clip,email,api,import,share,chat], source_meta jsonb)
- `note_versions` (id, note_id, content_json, content_md, title, author_id, created_at, reason enum[edit,restore,cleanup,voice,chat,import]) — unlimited
- `collections` (id, owner_id, name, description, created_at, pinned_at, pin_order, trashed_at)
- `note_collections` (note_id, collection_id) — many-to-many
- `note_links` (from_note, to_note) — from `@` mentions
- `attachments` (id, note_id, kind enum[image,pdf,file,audio,email], storage_path, mime, bytes, status enum[processing,understood,error,external], page_count, extracted_text, error)
- `chunks` (id, note_id, attachment_id null, ordinal, text, embedding vector(1536), page null) — for Deep Search, Heads Up, Chat retrieval
- `voice_recordings` (id, note_id, storage_path, duration_s, transcript_json (segments with speaker + timestamps), status)
- `templates` (id, owner_id, name, content_json, collection_ids[], shared_with[])
- `chats` (id, owner_id, title, model, created_at) / `chat_messages` (id, chat_id, role, parts jsonb, feedback enum[up,down,null], feedback_text, created_at)
- `shares` (resource_type enum[note,collection,template], resource_id, grantee_email, grantee_id null, role enum[viewer,editor], invited_at)
- `api_tokens` (id, owner_id, name, token_hash, created_at, last_used_at)
- `email_senders` (id, owner_id, email, verified_at, instructions)
- `user_settings` (owner_id, email_instructions, default_model, theme)

## Features — every Mem feature, mapped

Each line ends with its phase (P1–P4). "Accept:" lines are the checks that must pass.

### Notes & editor (P1) — ref `features_editor.md`
- Create Note button + pencil icon; `Cmd/Ctrl+N` (web: `Ctrl+N` on Mac).
- **Paste to create**: `Cmd+V` on the notes list creates a note from the clipboard.
- Title + rich body. Formatting bar on selection (bold, italic, strike, headings, link, clear formatting "slashed T").
- Markdown shortcuts exactly as in the reference: `#`…`######` + space, `**bold**`, `*italic*`, `> ` quote, ``` code, `- ` bullets, `[] ` checklist, `1 ` numbered, Tab/Shift+Tab indent, `--- ` divider, `| ` table; Return twice exits lists/quotes, three times exits code.
- Slash menu `/`: headings, lists, checklist, quote, code, divider, table, image, file, template.
- Images and files: drag-and-drop, paste, `/image`; files via `/file`. Uploaded to Supabase Storage.
- `@` mention: link an existing note, or "Create a new note" with that title. Backlinks shown at note bottom.
- `#` in the body: add the note to a collection (existing or new).
- 3-dot menu: Organize, Auto-organize, Pin, Share, View version history, Copy link, Move to Trash.
- Find in note: `Cmd+F`, next `Cmd+G`, previous `Cmd+E`.
- Accept: typing `## Hello` produces an H2; `[] ` produces a checkbox; `@Ex` lists matching notes and inserting creates a `note_links` row; `#Trips` adds the note to "Trips".

### Collections (P1; auto-organize P2) — ref `features_collections.md`
- Collections instead of folders; a note can be in many. Organize dialog (`Cmd+O`): type to filter/create.
- Collection page: description, list of notes, sort (last modified / created / title), pin, share, 3-dot menu.
- **Auto-organize** (`Cmd+Shift+O`): AI picks one or more existing collections or creates a new one (P2).
- Accept: a note added to two collections appears in both; removing from one leaves the other.

### Pinning (P1) — ref `features_pinning.md`
- Pin notes and collections (`Cmd+Shift+P`, pin icon, list row menu, sidebar hover). Collapsible **Pinned** sidebar section, drag to reorder. `Cmd+Ctrl+1..9` opens pinned item N.
- Accept: pin order persists after reload and across devices.

### Tabs & split screen (P1) — ref `features_tabs-and-split-screen.md`
- Every opened note/collection/search/home opens as a tab; drag to reorder; move tabs between panes.
- Split view: up to **two** panes plus the right panel (Heads Up / Chat). `Cmd+Click` or `Cmd+Enter` opens in the other pane; `Cmd+.` create/switch pane; `Cmd+Option+T` move note to other pane.
- Close tab (`Cmd+W`), close all in a pane; closing all in the second pane removes it; main pane keeps Home.
- New note opens in the last-clicked pane. Right panel follows the last-clicked note/collection.
- Accept: open A, Cmd+Click B → two panes; reload restores the tabs.

### Bulk actions (P1; AI actions P2) — ref `features_bulk-actions.md`
- Multi-select on any list: row checkbox, Shift-click range, `X` / `Shift+X`, J/K/arrows, Space preview, Enter open.
- Notes: Organize, Auto-organize (P2), Chat with selected (P2), Delete → Trash. Collections: Chat (P2), Delete.

### Trash (P1) — ref `features_trash.md`
- Moving to Trash is reversible; Trash page (profile menu) to restore or delete forever; bulk; **auto-delete after 30 days** (scheduled job / on-load sweep).

### Version history (P1) — ref `features_version-history.md`
- Automatic versions as a note changes (debounced, e.g. on 2 s idle and on blur), unlimited.
- 3-dot → View version history: list above the title, click to view ("Viewing"), inline diff **red = removed, blue = added**, "Restore version" (current version stays in history), "Return to editing".
- Shows author when available. AI edits (Clean Up, Voice, Chat) create versions with a reason.

### Templates (P1) — ref `features_templates.md`
- Templates page (profile menu) with an editor like the note editor. Variables: `{{date}}` → today, `{{name}}` → prompt for a value.
- Use: "Start with template" at the bottom of an empty note, or `/` + template name. Associate templates with collections. Shareable (P4).
- Ship starter templates: Meeting notes, 1:1, Weekly plan, Daily journal, Project brief, Interview, Sales call, Bug report.

### Search (P1 keyword; P2 Deep Search) — ref `features_search.md`
- Tier 1 `Cmd+K` typeahead on titles. Tier 2 Enter → full results page with keyword matches and filters (collection, date range, source, has attachment). Tier 3 **Deep Search** toggle: semantic matches via embeddings, including PDF pages and images (P2), with previews; click opens a lightbox.

### Keyboard shortcuts (P1) — ref `features_keyboard-shortcuts.md`
- Implement the full table from the reference (Mac and Windows; web variants where browsers reserve a key). `Cmd+/` opens the shortcuts panel. Navigation: back/forward, Home `Cmd+Shift+H`, Collections `Cmd+Shift+C`, Settings `Cmd+,`, tabs 1–9, toggle right panel `Cmd+\`, toggle sidebar, focused view.

### Imports & export (P1) — refs `features_imports.md`, `migration_save-a-copy.md`
- Import `.md` / `.txt` by drag-and-drop onto Notes or the Imports page (≈1,000 files per batch); "Imported N notes" link to the new notes.
- **Import a Mem export ZIP** (priority for the owner): the folder layout is `notes/*.md`, `collections/*` (indexes linking notes), `attachments/*`, optional `export-report.md`. Recreate notes, collection membership and attachments; keep original created/updated dates when present in front-matter; voice transcripts become attached recordings/transcripts.
- Export: ZIP with the same layout (notes/, collections/, attachments/), so a Kept library can always leave.

### Offline & sync (P1) — ref `features_offline-mode-syncing.md`
- Create and edit offline (IndexedDB); queue syncs when online. Sync status in the profile menu ("Up to date" / "N changes waiting"). Service worker caches the app shell.

### Chat with your notes (P2) — refs `features_chat.md`, `features_chat-limits.md`, `guides_bring-ai-context-to-mem-agent.md`
- Right panel (`Cmd+J`): "Tell or ask Kept something". New chat (+), past chats (clock), model picker (locked once a chat starts).
- Tools the model can call: search notes (semantic + keyword + time range), read note, create note, edit note (creates a version), add/remove collections, create collection, move to trash. Always cite notes used; citations open the note or the file lightbox.
- Context: the open note appears as a removable chip; `+` attaches notes/collections; `@Note` and `#Collection` in the message.
- Batches big operations (~50 notes) and asks "Would you like me to continue?"; "Show thought process" reveals tool calls.
- Thumbs up/down with optional text; copy button; "save this as a note".
- Stream responses. Keep a long-term "About me" context note the user can paste (the bring-context guide) and edit.

### Heads Up (P2) — ref `features_heads-up.md`
- Right-panel tab (`Cmd+Shift+K`) for the open note: **Meeting Timeline** (past meeting notes with the same person/series, newest first), **Related Topic Bundle** (semantically related notes), **Related Collections**, **Find More**. Click opens side-by-side. Works on new and existing notes; updates as you type (debounced).

### Clean Up (P2) — ref `features_clean-up.md`
- Broom icon / `Cmd+Shift+U`: AI rewrites for grammar, spelling, headings, lists, flow without changing meaning. Shows inline diff (**blue added, red struck-through removed**). Accept (`Cmd+Shift+Y`), Refine with instructions (builds on the last result), X to discard. `Cmd+Shift+M` = Clean Up + Auto-organize. Accepting creates a version.

### Voice Mode (P2 web; P4 Mac system audio) — ref `features_voice-mode.md`
- Mic icon on a note / `Cmd+Shift+N` for a new voice note. Record (pause/resume, Done). Transcribe, then the AI decides intent: brain dump → organized note; meeting → summary, decisions, action items with **speaker separation**; edit instructions → edits the note.
- Review: Accept / Refine (instructions) / Reject. Accepting attaches the recording + transcript at the bottom of the note: player with play/pause and ±5 s, transcript beside it, "Incorporate into note", "Refine note with transcript".
- Web/iPhone: microphone only (MediaRecorder). Mac app (P4): microphone + system audio for Zoom/Meet/Teams/YouTube.

### PDF & image understanding (P2) — ref `features_pdf-and-image-understanding.md`
- On upload, process in the background: PDF text per page (first 100 pages in detail, summary of the rest), images via a vision model (text, handwriting, tables, objects). Status chip: processing → "understood" tooltip, or error; externally linked images show "can't be indexed".
- PDFs show as inline embed (collapsible to a chip) + lightbox reader. Images: hover → **Insert text** above/below (OCR).
- Indexed content feeds Search, Deep Search and Chat (with page citations). Max 25 MB. No monthly page limit (it's the owner's own app).

### Capture from anywhere (P3) — refs `features_chrome-extension.md`, `features_email-to-mem.md`, `features_share-to-mem.md`, `features_api.md`, `features_zapier.md`
- **Chrome extension** (`kept/extension`, Manifest V3): clip full page or selection (`Ctrl+M`); instructions box ("summarize", "key points", `#Collection`, `@Note` to append); YouTube → summary + key takeaways (from captions); save to new note / existing note / collection; edit, rename, delete from the popup; copy; per-site settings. Notes from it land in a "Web Clips" collection plus any chosen.
- **Email to Kept**: an inbound-email webhook (`/api/inbound/email`, provider-agnostic; document setup for one provider) accepts mail from verified sender addresses only; creates an organized note, auto-organizes, attaches the original `.eml`. Settings → Integrations → Email: sender list with verification, custom instructions.
- **Share to Kept** (iPhone): PWA `share_target` in the web manifest → draft sheet → add collections → Done.
- **API**: `POST /api/v1/keep` ("Keep it": send any text/URL/transcript; Kept processes, organizes, returns the note), plus CRUD for notes and collections. Personal API tokens (hashed) in Settings. OpenAPI document at `/api/v1/openapi.json`. This also covers Zapier-style automation via webhooks.

### Sharing & teams (P4) — refs `guides_using-mem-as-a-team.md`, editor "Share"
- Notes private by default. Share a note or collection with an email (viewer/editor); people without an account get an invite link. Adding a note to a shared collection shares it. Real-time updates via Supabase Realtime; version history shows who edited.

### Mac app (P4)
- Desktop wrapper around the same web app (choose Tauri v2 or Electron after checking which can capture **system audio** on Apple-silicon macOS without extra drivers), with native shortcuts (`Cmd+N` etc.), a menu-bar quick capture, and Voice Mode recording mic + system audio.

## Phases and definition of done

- **P1 — Core notes app**: editor, notes list/Home, collections, pinning, tabs/split, bulk actions (non-AI), trash, version history, templates, keyword search, keyboard shortcuts, imports (incl. Mem export ZIP), export, offline + sync, auth (email magic link), setup screen when env vars are missing, PWA install.
- **P2 — AI**: Chat, Deep Search + embeddings pipeline, Heads Up, Clean Up, Auto-organize, Voice Mode (web), PDF & image understanding.
- **P3 — Capture**: Chrome extension, Email to Kept, Share target, API + tokens.
- **P4 — Sharing & Mac app**.

A phase is done when: `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass; every "Accept:" line for that phase has a test; the app runs with `npm run dev` against the owner's Supabase; and `README.md` explains setup (Supabase migrations, env vars, AI Gateway key, Vercel deploy) in plain words.
