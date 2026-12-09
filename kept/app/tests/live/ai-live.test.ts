/**
 * REAL calls to the Vercel AI Gateway with the free-tier models (npm run test:ai-live).
 * The browser client talks to the actual route handlers (in-process), which call the gateway.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DexieNotesRepository } from '@/lib/repo/dexieRepository';
import { GatewayAiService } from '@/lib/ai/gatewayClient';
import { Indexer, VectorCache } from '@/lib/ai/indexer';
import { deepSearch } from '@/lib/ai/semantic';
import { runChatTurn } from '@/lib/ai/chatRunner';
import { fromMarkdown } from '@/lib/content';
import { AiError } from '@/lib/ai/errors';
import { NEEDS_CREDIT_MESSAGE } from '@/lib/ai/config';
import type { ChatContext } from '@/lib/ai/protocol';
import * as chatRoute from '@/app/api/ai/chat/route';
import * as embedRoute from '@/app/api/ai/embed/route';
import * as cleanupRoute from '@/app/api/ai/cleanup/route';
import * as organizeRoute from '@/app/api/ai/organize/route';
import * as voiceRoute from '@/app/api/ai/voice/route';
import * as understandRoute from '@/app/api/ai/understand/route';
import * as statusRoute from '@/app/api/ai/status/route';

const routes: Record<string, (req: Request) => Response | Promise<Response>> = {
  chat: chatRoute.POST,
  embed: embedRoute.POST,
  cleanup: cleanupRoute.POST,
  organize: organizeRoute.POST,
  voice: voiceRoute.POST,
  understand: understandRoute.POST,
};

/** fetch() that runs Kept's own route handlers in-process. */
const inProcessFetch = async (input: string, init?: RequestInit): Promise<Response> => {
  const name = input.replace(/^.*\/api\/ai\//, '');
  const handler = routes[name];
  if (!handler) throw new Error(`no route ${name}`);
  return handler(new Request(`http://kept.test${input}`, init));
};

const fixture = (f: string) => readFileSync(path.join(import.meta.dirname, '..', 'fixtures', f));
const ai = new GatewayAiService('', inProcessFetch);
const ctx = (): ChatContext => ({ openNote: null, notes: [], collections: [], aboutMe: null, now: new Date().toString(), timeZone: 'UTC' });

describe('AI Gateway (live, free-tier models)', () => {
  let repo: DexieNotesRepository;
  let indexer: Indexer;
  let cache: VectorCache;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    expect(statusRoute.GET()).toBeTruthy();
    repo = new DexieNotesRepository(`live-${Date.now()}`);
    indexer = new Indexer(repo, ai);
    cache = new VectorCache(repo, indexer);
    ids.maui = (await repo.createNote({ title: 'Maui trip', content_json: fromMarkdown('Hawaiian Airlines flight HA 12 on June 4.\n\nFlight confirmation code: QX7P2L') })).id;
    ids.lisbon = (await repo.createNote({ title: 'Lisbon weekend', content_json: fromMarkdown('We booked a small guesthouse in Alfama, near the castle, for three nights.') })).id;
    ids.bread = (await repo.createNote({ title: 'Sourdough', content_json: fromMarkdown('Feed the starter 1:1:1, bulk ferment 5 hours, bake at 250°C covered for 20 minutes.') })).id;
    ids.taxes = (await repo.createNote({ title: 'Tax checklist', content_json: fromMarkdown('- [ ] Collect 1099 forms\n- [ ] Send receipts to the accountant') })).id;
    await indexer.drain();
    expect(indexer.status.state).not.toBe('error');
  });

  it('embeds notes (1536-d) and Deep Search finds by meaning', async () => {
    const chunks = await repo.liveChunks();
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(chunks[0].embedding).toHaveLength(1536);
    const hits = await deepSearch(repo, ai, cache, 'where are we staying in Portugal?');
    expect(hits[0]?.note.id).toBe(ids.lisbon);
  });

  it('chat answers from the notes with a citation', async () => {
    const res = await runChatTurn({
      deps: { repo, ai, cache },
      model: 'google/gemini-2.5-flash-lite',
      history: [],
      userText: 'What is my flight confirmation code for Maui? Cite the note.',
      context: ctx(),
    });
    expect(res.text).toContain('QX7P2L');
    expect(res.text).toContain(`kept:note/${ids.maui}`);
    expect(res.tools.length).toBeGreaterThan(0);
  });

  it('chat with a model that needs credit explains how to fix it', async () => {
    const err = await ai
      .chatStep({ model: 'anthropic/claude-sonnet-4.5', messages: [{ role: 'user', content: 'hi' }], context: ctx() }, () => undefined)
      .catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.code).toBe('needs-credit');
    expect(err.message).toBe(NEEDS_CREDIT_MESSAGE);
  });

  it('Clean Up fixes a messy note without losing facts', async () => {
    const res = await ai.cleanUp({ title: 'Meeting', markdown: 'met w/ priya abt launch.  date is march 14 budget owner priya. todo: email supplier in lisbon,book venue' });
    expect(res.markdown.toLowerCase()).toContain('march 14');
    expect(res.markdown.toLowerCase()).toContain('priya');
    expect(res.markdown.toLowerCase()).toContain('supplier');
    expect(res.markdown).not.toMatch(/^```/);
  });

  it('Auto-organize picks an existing collection or proposes a new one', async () => {
    const res = await ai.autoOrganize({
      notes: [
        { id: ids.maui, title: 'Maui trip', text: 'Hawaiian Airlines flight HA 12 on June 4. Confirmation QX7P2L', collections: [] },
        { id: ids.bread, title: 'Sourdough', text: 'Feed the starter, bulk ferment 5 hours, bake at 250°C', collections: [] },
      ],
      collections: [
        { name: 'Travel', description: 'Trips, flights and bookings' },
        { name: 'Work', description: '' },
      ],
    });
    const maui = res.assignments.find((a) => a.noteId === ids.maui);
    const bread = res.assignments.find((a) => a.noteId === ids.bread);
    expect(maui?.collections).toContain('Travel');
    expect(bread?.collections.length).toBeGreaterThan(0);
    expect(bread?.collections).not.toContain('Travel');
  });

  it('reads text in an image (OCR) and indexes it', async () => {
    const note = await repo.createNote({ title: 'Breakfast' });
    const att = await repo.addAttachment(note.id, new Blob([fixture('receipt.png')], { type: 'image/png' }), 'receipt.png');
    await indexer.drain();
    const a = await repo.getAttachment(att.id);
    expect(a?.status).toBe('understood');
    expect(a?.extracted_text).toContain('KEPT-4271');
    const hits = await deepSearch(repo, ai, cache, 'bakery receipt with croissants');
    expect(hits.some((h) => h.attachment?.id === att.id)).toBe(true);
  });

  it('reads a PDF page by page', async () => {
    const res = await ai.understand({ name: 'launch-plan.pdf', mime: 'application/pdf', blob: new Blob([fixture('launch-plan.pdf')], { type: 'application/pdf' }) });
    expect(res.kind).toBe('pdf');
    expect(res.pageCount).toBe(2);
    expect(res.text).toContain('--- Page 2 ---');
    expect(res.text).toMatch(/49 euros/i);
  });

  it('Voice Mode transcribes a recording and writes the note', async () => {
    const res = await ai.voice(new Blob([fixture('voice-memo.mp3')], { type: 'audio/mpeg' }), { mode: 'new', note: null });
    // Speech recognition may write "oat milk", "oat-milk" or "oatmilk" — compare without punctuation/spaces.
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    const transcript = res.transcript.map((s) => s.text).join(' ');
    const said = `transcript: ${JSON.stringify(res.transcript)} | note: ${res.markdown}`;
    expect(flat(transcript), said).toContain('oatmilk');
    expect(flat(transcript), said).toContain('dentist');
    expect(flat(res.markdown), said).toContain('dentist');
    expect(['brain-dump', 'meeting', 'edit']).toContain(res.intent);
  });
});
