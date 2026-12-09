# Phase 2 — AI features (follow-up request)

Build **Phase 2** of SPEC.md (`../SPEC.md`, section "Phases and definition of done"):
Chat with your notes, Deep Search + embeddings pipeline, Heads Up, Clean Up,
Auto-organize (single + bulk), Voice Mode (web), PDF & image understanding
(including OCR "Insert text"). Read the matching Mem help docs in `../docs/mem-help/`
for each feature's behaviour, and keep everything Phase 1 already does working.

## Facts already established (verified live from this machine)
- AI goes through the **Vercel AI Gateway** with the AI SDK (`ai` package, v7 — read
  `node_modules/ai/docs/` after installing; don't rely on remembered v6 APIs). Use plain
  `"provider/model"` strings; no provider-specific packages.
- `AI_GATEWAY_API_KEY` is set to the placeholder `proxy-injected` in this environment: a
  network proxy injects the real key into requests to `ai-gateway.vercel.sh`. Real calls
  work. Never print, log or commit a key.
- The owner's gateway account is on the **free tier**. Confirmed working:
  - chat / vision / PDF / audio input: `google/gemini-2.5-flash-lite`
  - text: `meta/llama-4-scout`
  - embeddings: `google/gemini-embedding-001` with `dimensions: 1536` (matches the
    `vector(1536)` column already in `supabase/migrations/`).
  - Refused on free tier: Anthropic and OpenAI chat models, `openai/text-embedding-3-*`.
  Make these the defaults, in one config module. The chat model picker should list them
  first and still offer stronger models (Claude, GPT, Gemini Pro), showing a clear,
  actionable message ("This model needs AI Gateway credit — add credit in Vercel →
  AI Gateway, or pick a free model") when the gateway refuses one. No silent fallback to
  another model.

## Architecture changes this needs
- Phase 1 is a static export (`output: 'export'` in `next.config.mjs`, served by
  `scripts/serve-static.mjs`). AI needs server code, so switch to a normal Next.js
  server build (route handlers under `src/app/api/...`, Node.js runtime, streaming for
  chat). Update the `serve` script, the Playwright `webServer`, and the README. The app
  must still work offline for notes; AI features show "offline" states when unreachable.
- Implement `AiService` (`src/lib/ai/AiService.ts`) with a gateway-backed client that
  calls the new routes; the server routes hold the gateway calls. Keep
  `UnconfiguredAiService` for when `AI_GATEWAY_API_KEY` is missing, with a clear setup
  message (no fake output, ever).
- Embeddings pipeline: chunk note text + extracted PDF/image text, embed, store locally
  (Dexie) so Deep Search works in local-only mode, and push to the `chunks` table when
  Supabase sync is configured. Re-embed only changed notes.
- Chat: streaming, tools that search/read notes and create/edit notes, citations that
  open the cited note, model picker, chat history (chats/chat_messages tables + Dexie),
  context chips for selected notes/collections, and the chat limits behaviour in the docs.

## Testing
- Unit tests for chunking, prompt building, tool handlers, result parsing.
- Playwright e2e for every AI feature's UI. Tests may inject a scripted `AiService`
  double (test-only, behind an explicit test flag — never reachable in production).
- Plus a small `test:ai-live` suite that makes **real** gateway calls with the free models
  above (chat reply with a citation, embed + deep search, clean up, auto-organize, image
  OCR on a fixture PNG, PDF text on a fixture PDF, voice transcription of a short fixture
  audio clip). Run it and make it pass.
- Definition of done: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`,
  and `npm run test:ai-live` all pass; README documents the AI setup and the free-tier
  model choice.
