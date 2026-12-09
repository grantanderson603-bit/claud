import { describe, expect, it } from 'vitest';
import { DexieNotesRepository } from '@/lib/repo/dexieRepository';
import { CONTINUE_PROMPT, contextUsage, executeTool, runChatTurn } from '@/lib/ai/chatRunner';
import { Indexer, VectorCache } from '@/lib/ai/indexer';
import { deepSearch } from '@/lib/ai/semantic';
import type { AiService, ChatStepResult } from '@/lib/ai/AiService';
import type { ChatContext, ChatStepRequest } from '@/lib/ai/protocol';
import { fromMarkdown } from '@/lib/content';
import { LIMITS } from '@/lib/ai/config';

/** Deterministic "embedding": hashed bag of words, so texts sharing words are similar. */
export function fakeEmbed(text: string): number[] {
  const v = new Array(1536).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 0;
    for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % 1536] += 1;
  }
  return v;
}

class ScriptedAi implements AiService {
  state = 'ready' as const;
  available = true;
  message = null;
  embedCalls: string[][] = [];
  steps: ((req: ChatStepRequest) => ChatStepResult)[] = [];
  understandCalls = 0;
  async chatStep(req: ChatStepRequest, onEvent: (e: { type: 'text'; delta: string }) => void): Promise<ChatStepResult> {
    const next = this.steps.shift();
    if (!next) throw new Error('no scripted step');
    const r = next(req);
    if (r.text) onEvent({ type: 'text', delta: r.text });
    return r;
  }
  async embed(texts: string[]) {
    this.embedCalls.push(texts);
    return texts.map(fakeEmbed);
  }
  async cleanUp() {
    return { markdown: '' };
  }
  async autoOrganize() {
    return { assignments: [] };
  }
  async voice(): Promise<never> {
    throw new Error('unused');
  }
  async understand() {
    this.understandCalls++;
    return { kind: 'image' as const, text: 'Receipt Corner Bakery croissants order code KEPT-4271\n---\nA bakery receipt', pageCount: null, summary: null };
  }
}

const ctx: ChatContext = { openNote: null, notes: [], collections: [], aboutMe: null, now: 'now', timeZone: 'UTC' };

async function setup() {
  const repo = new DexieNotesRepository(`ai-${Math.random().toString(36).slice(2)}`);
  const ai = new ScriptedAi();
  const indexer = new Indexer(repo, ai);
  const cache = new VectorCache(repo, indexer);
  return { repo, ai, indexer, cache, deps: { repo, ai, cache } };
}

describe('chat tools', () => {
  it('search finds keyword and semantic matches; read_note returns content and files', async () => {
    const { repo, indexer, deps } = await setup();
    const trip = await repo.createNote({ title: 'Lisbon trip', content_json: fromMarkdown('Flight TAP 202 on March 3, hotel in Alfama') });
    await repo.createNote({ title: 'Groceries', content_json: fromMarkdown('milk eggs') });
    await indexer.drain();
    const res = (await executeTool('search_notes', { query: 'Lisbon trip flight TAP hotel in Alfama' }, deps)) as { results: { id: string; match: string }[] };
    expect(res.results[0].id).toBe(trip.id);
    expect(res.results[0].match).toBe('keyword+semantic');
    const read = (await executeTool('read_note', { id: trip.id }, deps)) as { title: string; markdown: string };
    expect(read.title).toBe('Lisbon trip');
    expect(read.markdown).toContain('Alfama');
    expect(await executeTool('read_note', { id: 'nope' }, deps)).toEqual({ error: 'No note with that id.' });
  });

  it('create_note, edit_note (saves a chat version) and collections', async () => {
    const { repo, deps } = await setup();
    const created = (await executeTool('create_note', { title: 'Slow Horses', markdown: 'Status: To watch', collections: ['TV Shows'] }, deps)) as { id: string };
    expect((await repo.collectionsForNote(created.id)).map((c) => c.name)).toEqual(['TV Shows']);
    await executeTool('edit_note', { id: created.id, mode: 'append', markdown: 'Platform: Apple TV+' }, deps);
    const note = await repo.getNote(created.id);
    expect(note?.content_md).toContain('Status: To watch');
    expect(note?.content_md).toContain('Platform: Apple TV+');
    const versions = await repo.listVersions(created.id);
    expect(versions[0].reason).toBe('chat');
    expect(versions.some((v) => v.content_md.includes('Status: To watch') && !v.content_md.includes('Platform'))).toBe(true);
    const cols = (await executeTool('list_collections', {}, deps)) as { collections: { name: string; notes: number }[] };
    expect(cols.collections).toEqual([{ name: 'TV Shows', description: '', notes: 1 }]);
  });

  it('bulk tools stop at 50 notes and say how many are left', async () => {
    const { repo, deps } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 53; i++) ids.push((await repo.createNote({ title: `n${i}` })).id);
    const res = (await executeTool('add_to_collection', { note_ids: ids, collection: 'Bulk' }, deps)) as { done: number; not_done_over_batch_limit: number };
    expect(res.done).toBe(LIMITS.chatBatch);
    expect(res.not_done_over_batch_limit).toBe(3);
    const trash = (await executeTool('move_to_trash', { note_ids: ids.slice(0, 2) }, deps)) as { trashed: number };
    expect(trash.trashed).toBe(2);
    expect((await repo.listTrash()).notes).toHaveLength(2);
  });
});

describe('chat turn', () => {
  it('runs tool calls locally, then streams the cited answer', async () => {
    const { repo, ai, deps } = await setup();
    const n = await repo.createNote({ title: 'Maui trip', content_json: fromMarkdown('Flight confirmation code: QX7P2L') });
    ai.steps.push(() => ({ text: '', finishReason: 'tool-calls', toolCalls: [{ toolCallId: 't1', toolName: 'search_notes', input: { query: 'Maui flight confirmation', mode: 'keyword' } }] }));
    ai.steps.push((req) => {
      const toolMsg = req.messages.at(-1) as unknown as { role: string; content: { output: { value: { results: { id: string }[] } } }[] };
      expect(toolMsg.role).toBe('tool');
      const id = toolMsg.content[0].output.value.results[0].id;
      return { text: `Your code is **QX7P2L** ([Maui trip](kept:note/${id})).`, finishReason: 'stop', toolCalls: [] };
    });
    const texts: string[] = [];
    const res = await runChatTurn({ deps, model: 'google/gemini-2.5-flash-lite', history: [], userText: 'What is my flight code for Maui?', context: ctx, onText: (t) => texts.push(t) });
    expect(res.text).toContain(`kept:note/${n.id}`);
    expect(res.tools.map((t) => t.label)).toEqual(['Searched notes for “Maui flight confirmation”']);
    expect(res.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(texts.at(-1)).toContain('QX7P2L');
  });

  it('pauses with "Would you like me to continue?" after the step limit', async () => {
    const { ai, deps } = await setup();
    for (let i = 0; i < LIMITS.chatMaxSteps; i++) ai.steps.push(() => ({ text: '', finishReason: 'tool-calls', toolCalls: [{ toolCallId: `t${i}`, toolName: 'list_collections', input: {} }] }));
    const res = await runChatTurn({ deps, model: 'x', history: [], userText: 'organize everything', context: ctx });
    expect(res.notice).toBe(CONTINUE_PROMPT);
    expect(res.text).toContain('Would you like me to continue');
  });

  it('warns when a chat nears the context window', () => {
    expect(contextUsage('meta/llama-4-scout', [], ctx).level).toBe('ok');
    const big = [{ role: 'user' as const, content: 'x'.repeat(128_000 * 4 * 0.7) }];
    expect(contextUsage('meta/llama-4-scout', big, ctx).level).toBe('warn');
    const huge = [{ role: 'user' as const, content: 'x'.repeat(128_000 * 4) }];
    expect(contextUsage('meta/llama-4-scout', huge, ctx).level).toBe('full');
  });
});

describe('indexer', () => {
  it('embeds only changed notes and indexes understood images for Deep Search', async () => {
    const { repo, ai, indexer, cache } = await setup();
    const a = await repo.createNote({ title: 'Alpha', content_json: fromMarkdown('first text') });
    await repo.createNote({ title: 'Beta', content_json: fromMarkdown('second text') });
    await indexer.drain();
    const firstCalls = ai.embedCalls.flat().length;
    expect(firstCalls).toBe(2);
    await indexer.drain();
    expect(ai.embedCalls.flat().length).toBe(firstCalls); // nothing changed
    await repo.updateNote(a.id, { content_json: fromMarkdown('first text, edited') });
    await indexer.drain();
    expect(ai.embedCalls.flat().length).toBe(firstCalls + 1);

    const photo = await repo.createNote({ title: 'Breakfast' });
    const att = await repo.addAttachment(photo.id, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), 'receipt.png');
    expect(att.status).toBe('processing');
    await indexer.drain();
    expect(ai.understandCalls).toBe(1);
    expect((await repo.getAttachment(att.id))?.status).toBe('understood');
    const hits = await deepSearch(repo, ai, cache, 'receipt Corner Bakery croissants order code KEPT 4271 breakfast');
    expect(hits[0].note.id).toBe(photo.id);
    expect(hits[0].attachment?.id).toBe(att.id);
  });
});
