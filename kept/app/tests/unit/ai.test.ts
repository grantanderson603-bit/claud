import { describe, expect, it } from 'vitest';
import { chunkId, chunkPages, chunkText, estimateTokens, hashText } from '@/lib/ai/chunking';
import { chatInstructions, cleanUpPrompt, organizePrompt, understandPrompt, voicePrompt } from '@/lib/ai/prompts';
import { normalizeAssignments, normalizeVoice, parseCitations, parseCleanUp, parseUnderstanding, stripFence } from '@/lib/ai/parse';
import { classifyGatewayError } from '@/lib/ai/errors';
import { cosine, mean, parseEmbedding } from '@/lib/ai/vector';
import { extractPeople, isMeetingLike, meetingTimeline, seriesKey } from '@/lib/ai/semantic';
import { CHAT_MODELS, EMBEDDING_DIMENSIONS, MODELS, NEEDS_CREDIT_MESSAGE } from '@/lib/ai/config';
import { CHAT_TOOLS, toolLabel } from '@/lib/ai/tools';
import { GatewayAiService } from '@/lib/ai/gatewayClient';
import { renderChatMarkdown } from '@/lib/chatMarkdown';
import type { ChatContext } from '@/lib/ai/protocol';
import type { Note } from '@/lib/types';

describe('config', () => {
  it('defaults to the free-tier models and lists them first in the picker', () => {
    expect(MODELS.chat).toBe('google/gemini-2.5-flash-lite');
    expect(MODELS.text).toBe('meta/llama-4-scout');
    expect(MODELS.embedding).toBe('google/gemini-embedding-001');
    expect(EMBEDDING_DIMENSIONS).toBe(1536);
    const tiers = CHAT_MODELS.map((m) => m.tier);
    expect(tiers.indexOf('credit')).toBeGreaterThan(tiers.lastIndexOf('free'));
    expect(CHAT_MODELS.some((m) => m.id.startsWith('anthropic/'))).toBe(true);
  });
});

describe('chunking', () => {
  it('splits on paragraphs, keeps overlap, prefixes the title', () => {
    const para = (n: number) => `Paragraph ${n} ` + 'word '.repeat(60);
    const text = Array.from({ length: 8 }, (_, i) => para(i)).join('\n\n');
    const chunks = chunkText(text, { prefix: 'My note', size: 700, overlap: 100 });
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.text.startsWith('My note\n'))).toBe(true);
    expect(chunks.every((c) => c.text.length <= 700 + 'My note\n'.length + 120)).toBe(true);
    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i));
  });

  it('hard-splits a giant paragraph and handles empty text', () => {
    expect(chunkText('a'.repeat(3000), { size: 1000 }).length).toBeGreaterThanOrEqual(3);
    expect(chunkText('   ')).toEqual([]);
    expect(chunkText('', { prefix: 'Only a title' })).toEqual([{ ordinal: 0, text: 'Only a title', page: null }]);
  });

  it('keeps PDF page numbers', () => {
    const chunks = chunkPages('--- Page 1 ---\nIntro text\n--- Page 2 ---\nPricing is 49 euros', { prefix: 'plan.pdf' });
    expect(chunks.map((c) => c.page)).toEqual([1, 2]);
    expect(chunks[1].text).toContain('49 euros');
  });

  it('hashes and ids are stable', () => {
    expect(hashText('hello')).toBe(hashText('hello'));
    expect(hashText('hello')).not.toBe(hashText('hello!'));
    const id = chunkId('n1', null, 0);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(chunkId('n1', null, 0)).toBe(id);
    expect(chunkId('n1', null, 1)).not.toBe(id);
    expect(estimateTokens('x'.repeat(400))).toBe(100);
  });
});

describe('prompt building', () => {
  const ctx: ChatContext = {
    openNote: { id: 'n1', title: 'Weekly plan', markdown: '- [ ] ship', updated_at: '2026-12-01', collections: ['Work'] },
    notes: [{ id: 'n2', title: 'Ideas', markdown: 'Some ideas', updated_at: '2026-11-01', collections: [] }],
    collections: [{ id: 'c1', name: 'Trips', description: 'Travel', noteTitles: [{ id: 'n3', title: 'Lisbon' }] }],
    aboutMe: 'I run a bakery.',
    now: 'Wed Dec 09 2026',
    timeZone: 'Europe/Lisbon',
  };
  it('chat instructions include citations format, batch limit, context and about-me', () => {
    const s = chatInstructions(ctx);
    expect(s).toContain('[Note title](kept:note/NOTE_ID)');
    expect(s).toContain('at most 50 notes');
    expect(s).toContain("Would you like me to continue with the remaining work?");
    expect(s).toContain('<note id="n1"');
    expect(s).toContain('#Trips');
    expect(s).toContain('Lisbon [n3]');
    expect(s).toContain('I run a bakery.');
    expect(s).toContain('Wed Dec 09 2026');
  });
  it('clean up refine builds on the previous result', () => {
    const first = cleanUpPrompt({ title: 'T', markdown: 'teh text' });
    expect(first.prompt).toContain('teh text');
    expect(first.instructions).toMatch(/Do NOT change the meaning/);
    const refine = cleanUpPrompt({ title: 'T', markdown: 'teh text', previous: 'The text.', instructions: 'More formal' });
    expect(refine.prompt).toContain('Your previous cleaned-up version');
    expect(refine.prompt).toContain('More formal');
  });
  it('organize and voice and understand prompts carry their inputs', () => {
    const o = organizePrompt({ notes: [{ id: 'a', title: 'Flight', text: 'TAP to Lisbon', collections: [] }], collections: [{ name: 'Trips', description: '' }] });
    expect(o.prompt).toContain('- Trips');
    expect(o.prompt).toContain('<note id="a"');
    const v = voicePrompt({ mode: 'refine', note: { title: 'N', markdown: 'body' }, transcript: [{ speaker: 'Ana', start: 3, end: 5, text: 'hi' }], instructions: 'shorter' }, false);
    expect(v.prompt).toContain('[3s] Ana: hi');
    expect(v.prompt).toContain('shorter');
    expect(v.instructions).toContain('"meeting"');
    expect(understandPrompt('pdf', 'x.pdf')).toContain('--- Page N ---');
  });
});

describe('result parsing', () => {
  it('strips fences and a repeated title from Clean Up output', () => {
    expect(stripFence('```markdown\n# Hi\n```')).toBe('# Hi');
    expect(parseCleanUp('# My Note\n\nFixed text.', 'My note')).toBe('Fixed text.\n');
  });
  it('normalizes organize assignments', () => {
    const out = normalizeAssignments(
      { assignments: [{ noteId: 'a', collections: ['#Trips', 'trips', 'Work'] }, { noteId: 'zzz', collections: ['X'] }] },
      [{ id: 'a', collections: ['Work'] }],
    );
    expect(out).toEqual([{ noteId: 'a', collections: ['Trips'] }]);
  });
  it('parses PDF pages, page count and summary', () => {
    const r = parseUnderstanding('pdf', '--- Page 1 ---\nA\n--- Page 2 ---\nB\n--- Summary of remaining pages ---\nMore\n--- Page count: 140 ---');
    expect(r.pageCount).toBe(140);
    expect(r.summary).toBe('More');
    expect(r.text).toContain('--- Page 2 ---\nB');
    expect(parseUnderstanding('image', 'Total $7.40\n---\nA receipt').text).toContain('$7.40');
  });
  it('normalizes voice results and keeps a given transcript', () => {
    const v = normalizeVoice({ intent: 'weird', title: '', markdown: '# Groceries\n\n- milk', transcript: [{ speaker: '', start: '1', text: 'buy milk' }] }, '');
    expect(v.intent).toBe('brain-dump');
    expect(v.transcript[0]).toEqual({ speaker: 'Speaker 1', start: 1, end: 1, text: 'buy milk' });
    expect(v.title).toBe('buy milk');
    const kept = normalizeVoice({ intent: 'edit', title: 'X', markdown: 'y', transcript: [] }, 'X', [{ speaker: 'A', start: 0, end: 1, text: 't' }]);
    expect(kept.transcript).toHaveLength(1);
  });
  it('finds citations', () => {
    const c = parseCitations('See [Plan](kept:note/abc) and [deck.pdf, p. 3](kept:attachment/f1#page=3) and [Plan](kept:note/abc).');
    expect(c).toEqual([
      { kind: 'note', id: 'abc', page: null, label: 'Plan' },
      { kind: 'attachment', id: 'f1', page: 3, label: 'deck.pdf, p. 3' },
    ]);
  });
});

describe('errors', () => {
  it('turns a free-tier refusal into the actionable credit message', () => {
    const e = classifyGatewayError({ statusCode: 403, message: 'Free tier users do not have access to this model. Buy AI Gateway Credit…' });
    expect(e.code).toBe('needs-credit');
    expect(e.message).toBe(NEEDS_CREDIT_MESSAGE);
    expect(classifyGatewayError({ statusCode: 429, message: 'slow down' }).code).toBe('rate-limited');
    expect(classifyGatewayError({ lastError: { statusCode: 401, message: 'Unauthorized' } }).code).toBe('not-configured');
  });
});

describe('vectors', () => {
  it('cosine, mean and pgvector parsing', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(mean([[1, 3], [3, 5]])).toEqual([2, 4]);
    expect(parseEmbedding('[0.5,1]')).toEqual([0.5, 1]);
    expect(parseEmbedding([1, 2])).toEqual([1, 2]);
  });
});

describe('Heads Up heuristics', () => {
  const note = (id: string, title: string, md = '', created = '2026-01-01'): Note =>
    ({ id, title, content_md: md, created_at: created, updated_at: created, source: 'typed', trashed_at: null }) as unknown as Note;
  it('series keys drop dates, people come from "with" and Attendees', () => {
    expect(seriesKey('1:1 with Sam — Monday, March 3')).toBe('1:1 with sam');
    expect(seriesKey('Weekly sync 2026-03-10')).toBe('weekly sync');
    expect(extractPeople(note('x', 'Call with Priya Raman', '**Attendees:** Ana, Ben and Cara'))).toEqual(['priya raman', 'ana', 'ben', 'cara']);
    expect(isMeetingLike(note('x', 'Groceries'))).toBe(false);
    expect(isMeetingLike(note('x', 'Notes', 'Attendees: Ana'))).toBe(true);
  });
  it('meeting timeline threads the same person or series, newest first', () => {
    const cur = note('cur', '1:1 with Sam — Dec 9', '', '2026-12-09');
    const all = [
      note('a', '1:1 with Sam — Nov 2', '', '2026-11-02'),
      note('b', '1:1 with Sam — Nov 30', '', '2026-11-30'),
      note('c', 'Planning meeting', 'Attendees: Sam, Ana', '2026-10-01'),
      note('d', 'Groceries', 'milk', '2026-12-01'),
      note('e', '1:1 with Alex', '', '2026-12-02'),
    ];
    expect(meetingTimeline(cur, all).map((n) => n.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('tools', () => {
  it('every tool has a JSON schema and a label', () => {
    for (const [name, spec] of Object.entries(CHAT_TOOLS)) {
      expect(spec.parameters.type).toBe('object');
      expect(toolLabel(name, { query: 'x', title: 't', name: 'n', note_ids: [1], collection: 'c' })).toBeTruthy();
    }
    expect(toolLabel('add_to_collection', { note_ids: ['a', 'b'], collection: 'Trips' })).toBe('Added 2 note(s) to #Trips');
  });
});

describe('gateway client', () => {
  it('parses the NDJSON chat stream, including split lines', async () => {
    const lines = [
      JSON.stringify({ type: 'text', delta: 'Hel' }) + '\n' + JSON.stringify({ type: 'text', delta: 'lo' }).slice(0, 10),
      JSON.stringify({ type: 'text', delta: 'lo' }).slice(10) + '\n' + JSON.stringify({ type: 'tool-call', toolCallId: 't1', toolName: 'search_notes', input: { query: 'x' } }) + '\n',
      JSON.stringify({ type: 'finish', finishReason: 'tool-calls' }) + '\n',
    ];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const l of lines) c.enqueue(new TextEncoder().encode(l));
        c.close();
      },
    });
    const svc = new GatewayAiService('', async () => new Response(body, { status: 200 }));
    const seen: string[] = [];
    const res = await svc.chatStep({ model: MODELS.chat, messages: [], context: {} as ChatContext }, (e) => seen.push(e.type));
    expect(res.text).toBe('Hello');
    expect(res.toolCalls).toEqual([{ toolCallId: 't1', toolName: 'search_notes', input: { query: 'x' } }]);
    expect(res.finishReason).toBe('tool-calls');
    expect(seen).toEqual(['text', 'text', 'tool-call', 'finish']);
  });

  it('turns error responses and stream errors into AiErrors', async () => {
    const svc = new GatewayAiService('', async () => Response.json({ error: { code: 'needs-credit', message: NEEDS_CREDIT_MESSAGE } }, { status: 402 }));
    await expect(svc.cleanUp({ title: '', markdown: 'x' })).rejects.toMatchObject({ code: 'needs-credit', message: NEEDS_CREDIT_MESSAGE });
    const streamErr = new GatewayAiService('', async () => new Response(JSON.stringify({ type: 'error', code: 'needs-credit', message: 'credit' }) + '\n'));
    await expect(streamErr.chatStep({ model: 'x', messages: [], context: {} as ChatContext }, () => undefined)).rejects.toMatchObject({ code: 'needs-credit' });
  });
});

describe('chat markdown', () => {
  it('renders citations as buttons and escapes raw HTML and unsafe links', () => {
    const html = renderChatMarkdown('Hi <script>alert(1)</script> [Plan](kept:note/abc) [x](javascript:alert(1)) [pdf](kept:attachment/f1#page=2)');
    expect(html).not.toContain('<script>');
    expect(html).toContain('data-kind="note" data-id="abc"');
    expect(html).toContain('data-page="2"');
    expect(html).not.toContain('javascript:');
  });
});
