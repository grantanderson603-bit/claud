/**
 * Runs a chat turn: asks the model for a step, runs any tool calls against the
 * local notes store, sends the results back, repeats (up to LIMITS.chatMaxSteps).
 */
import type { ModelMessage } from 'ai';
import type { DexieNotesRepository } from '../repo/dexieRepository';
import type { AiService } from './AiService';
import type { VectorCache } from './indexer';
import type { ChatContext } from './protocol';
import { LIMITS, chatModel } from './config';
import { estimateTokens } from './chunking';
import { deepSearch } from './semantic';
import { toolLabel } from './tools';
import { fromMarkdown } from '../content';
import type { ChatPart, Collection } from '../types';

export interface ChatDeps {
  repo: DexieNotesRepository;
  ai: AiService;
  cache: VectorCache;
}

type Input = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const idList = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

async function collectionByName(repo: DexieNotesRepository, name: string, create: boolean): Promise<Collection | undefined> {
  const clean = name.replace(/^#/, '').trim();
  if (!clean) return undefined;
  return (await repo.findCollectionByName(clean)) ?? (create ? await repo.createCollection(clean) : undefined);
}

/** Execute one chat tool. Always returns JSON-able data; problems come back as { error }. */
export async function executeTool(name: string, rawInput: unknown, deps: ChatDeps): Promise<unknown> {
  const { repo } = deps;
  const input = (rawInput ?? {}) as Input;
  switch (name) {
    case 'search_notes': {
      const query = str(input.query);
      const limit = Math.min(20, Math.max(1, Number(input.limit) || 8));
      const col = input.collection ? await collectionByName(repo, str(input.collection), false) : undefined;
      if (input.collection && !col) return { error: `No collection named “${str(input.collection)}”.`, results: [] };
      const from = str(input.from) || null;
      const to = str(input.to) || null;
      const mode = str(input.mode) || 'both';
      const results = new Map<string, Record<string, unknown>>();
      if (mode !== 'semantic') {
        for (const h of (await repo.search(query, { collectionId: col?.id, from, to })).slice(0, limit)) {
          results.set(h.note.id, {
            id: h.note.id,
            title: h.note.title || 'Untitled',
            updated: h.note.updated_at.slice(0, 10),
            snippet: h.excerpt ? clip(`${h.excerpt.before}${h.excerpt.match}${h.excerpt.after}`, 240) : clip(h.note.content_md, 200),
            match: 'keyword',
          });
        }
      }
      if (mode !== 'keyword' && deps.ai.available) {
        try {
          const hits = await deepSearch(repo, deps.ai, deps.cache, query, { collectionId: col?.id, from, to, limit, perNote: 1 });
          for (const h of hits) {
            const prev = results.get(h.note.id);
            const fileInfo = h.attachment
              ? { file: { attachment_id: h.attachment.id, name: h.attachment.name, kind: h.attachment.kind, page: h.chunk.page } }
              : {};
            results.set(h.note.id, {
              ...(prev ?? { id: h.note.id, title: h.note.title || 'Untitled', updated: h.note.updated_at.slice(0, 10) }),
              snippet: clip(h.chunk.text.split('\n').slice(1).join(' ') || h.chunk.text, 300),
              match: prev ? 'keyword+semantic' : 'semantic',
              ...fileInfo,
            });
          }
        } catch {
          /* semantic part unavailable; keyword results still count */
        }
      }
      return { results: [...results.values()].slice(0, limit) };
    }
    case 'list_notes': {
      const limit = Math.min(LIMITS.chatBatch, Math.max(1, Number(input.limit) || 20));
      const col = input.collection ? await collectionByName(repo, str(input.collection), false) : undefined;
      if (input.collection && !col) return { error: `No collection named “${str(input.collection)}”.` };
      const from = str(input.from);
      const to = str(input.to);
      const notes = (await repo.listNotes({ sort: 'updated', collectionId: col?.id })).filter((n) => {
        const d = n.updated_at.slice(0, 10);
        return (!from || d >= from) && (!to || d <= to);
      });
      return {
        total: notes.length,
        notes: notes.slice(0, limit).map((n) => ({ id: n.id, title: n.title || 'Untitled', updated: n.updated_at.slice(0, 10), created: n.created_at.slice(0, 10) })),
        ...(notes.length > limit ? { more: notes.length - limit } : {}),
      };
    }
    case 'read_note': {
      const note = await repo.getNote(str(input.id));
      if (!note || note.trashed_at) return { error: 'No note with that id.' };
      const cols = await repo.collectionsForNote(note.id);
      const files = await repo.listAttachments(note.id);
      return {
        id: note.id,
        title: note.title || 'Untitled',
        created: note.created_at,
        updated: note.updated_at,
        collections: cols.map((c) => c.name),
        markdown: clip(note.content_md, 15_000),
        files: files.map((a) => ({
          attachment_id: a.id,
          name: a.name,
          kind: a.kind,
          status: a.status,
          pages: a.page_count,
          text: a.extracted_text ? clip(a.extracted_text, 6000) : null,
        })),
      };
    }
    case 'create_note': {
      const title = str(input.title).trim() || 'Untitled';
      const note = await repo.createNote({ title, content_json: fromMarkdown(str(input.markdown)), source: 'chat', versionReason: 'chat' });
      const added: string[] = [];
      for (const name of idList(input.collections)) {
        const c = await collectionByName(repo, name, true);
        if (c) {
          await repo.addToCollection([note.id], c.id);
          added.push(c.name);
        }
      }
      return { id: note.id, title, collections: added, link: `kept:note/${note.id}` };
    }
    case 'edit_note': {
      const note = await repo.getNote(str(input.id));
      if (!note || note.trashed_at) return { error: 'No note with that id.' };
      const mode = str(input.mode) === 'append' ? 'append' : 'replace';
      const md = str(input.markdown);
      if (!md && !input.title) return { error: 'Nothing to change.' };
      await repo.recordVersion(note.id, 'edit');
      const content = md ? fromMarkdown(mode === 'append' ? `${note.content_md.trimEnd()}\n\n${md}` : md) : undefined;
      await repo.updateNote(note.id, { content_json: content, title: input.title ? str(input.title) : undefined });
      await repo.recordVersion(note.id, 'chat');
      return { ok: true, id: note.id, mode, link: `kept:note/${note.id}` };
    }
    case 'list_collections': {
      const counts = await repo.noteCountByCollection();
      return { collections: (await repo.listCollections()).map((c) => ({ name: c.name, description: c.description, notes: counts[c.id] ?? 0 })) };
    }
    case 'create_collection': {
      const name = str(input.name).trim();
      if (!name) return { error: 'A collection needs a name.' };
      const existing = await repo.findCollectionByName(name);
      const c = existing ?? (await repo.createCollection(name, str(input.description)));
      return { name: c.name, created: !existing };
    }
    case 'add_to_collection':
    case 'remove_from_collection': {
      const ids = idList(input.note_ids);
      const batch = ids.slice(0, LIMITS.chatBatch);
      const c = await collectionByName(repo, str(input.collection), name === 'add_to_collection');
      if (!c) return { error: `No collection named “${str(input.collection)}”.` };
      const valid = (await repo.listNotes({ ids: batch })).map((n) => n.id);
      if (name === 'add_to_collection') await repo.addToCollection(valid, c.id);
      else await repo.removeFromCollection(valid, c.id);
      return {
        collection: c.name,
        done: valid.length,
        ...(ids.length > batch.length ? { not_done_over_batch_limit: ids.length - batch.length, note: 'Ask the user whether to continue.' } : {}),
      };
    }
    case 'move_to_trash': {
      const ids = idList(input.note_ids);
      const batch = ids.slice(0, LIMITS.chatBatch);
      const valid = (await repo.listNotes({ ids: batch })).map((n) => n.id);
      await repo.trashNotes(valid);
      return {
        trashed: valid.length,
        recoverable: 'Notes stay in Trash for 30 days.',
        ...(ids.length > batch.length ? { not_done_over_batch_limit: ids.length - batch.length, note: 'Ask the user whether to continue.' } : {}),
      };
    }
    default:
      return { error: `Unknown tool ${name}.` };
  }
}

export const CONTINUE_PROMPT = "I've reached the limit for how much I can do in one turn. Would you like me to continue with the remaining work?";

export interface TurnResult {
  /** Model messages added this turn (user + assistant + tool), for the next turn's history. */
  messages: ModelMessage[];
  text: string;
  tools: Extract<ChatPart, { type: 'tool' }>[];
  notice: string | null;
}

export interface ContextUsage {
  tokens: number;
  limit: number;
  level: 'ok' | 'warn' | 'full';
}

export function contextUsage(model: string, history: ModelMessage[], context: ChatContext, next = ''): ContextUsage {
  const limit = chatModel(model).contextTokens;
  const tokens = estimateTokens(JSON.stringify(history) + JSON.stringify(context) + next) + 2500;
  return { tokens, limit, level: tokens > limit * 0.9 ? 'full' : tokens > limit * 0.6 ? 'warn' : 'ok' };
}

export async function runChatTurn(opts: {
  deps: ChatDeps;
  model: string;
  history: ModelMessage[];
  userText: string;
  context: ChatContext;
  signal?: AbortSignal;
  onText?: (fullText: string) => void;
  onTool?: (part: Extract<ChatPart, { type: 'tool' }>) => void;
}): Promise<TurnResult> {
  const { deps, model, context, signal } = opts;
  const added: ModelMessage[] = [{ role: 'user', content: opts.userText }];
  const tools: Extract<ChatPart, { type: 'tool' }>[] = [];
  let text = '';
  let notice: string | null = null;
  for (let step = 0; step < LIMITS.chatMaxSteps; step++) {
    let stepText = '';
    const res = await deps.ai.chatStep(
      { model, messages: [...opts.history, ...added], context },
      (e) => {
        if (e.type === 'text') {
          stepText += e.delta;
          opts.onText?.(joinText(text, stepText));
        }
      },
      signal,
    );
    text = joinText(text, res.text);
    const content: Exclude<ModelMessage['content'], string> = [];
    if (res.text) (content as unknown[]).push({ type: 'text', text: res.text });
    for (const c of res.toolCalls) (content as unknown[]).push({ type: 'tool-call', toolCallId: c.toolCallId, toolName: c.toolName, input: c.input });
    if (content.length) added.push({ role: 'assistant', content } as ModelMessage);
    if (!res.toolCalls.length) break;
    const results: unknown[] = [];
    for (const c of res.toolCalls) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      let output: unknown;
      try {
        output = await executeTool(c.toolName, c.input, deps);
      } catch (e) {
        output = { error: e instanceof Error ? e.message : String(e) };
      }
      const part = { type: 'tool' as const, toolCallId: c.toolCallId, toolName: c.toolName, input: c.input, output, label: toolLabel(c.toolName, c.input) };
      tools.push(part);
      opts.onTool?.(part);
      results.push({ type: 'tool-result', toolCallId: c.toolCallId, toolName: c.toolName, output: { type: 'json', value: output ?? null } });
    }
    added.push({ role: 'tool', content: results } as ModelMessage);
    if (step === LIMITS.chatMaxSteps - 1) {
      notice = CONTINUE_PROMPT;
      text = joinText(text, CONTINUE_PROMPT);
      added.push({ role: 'assistant', content: CONTINUE_PROMPT });
    }
  }
  return { messages: added, text, tools, notice };
}

function joinText(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return /\s$/.test(a) || /^\s/.test(b) ? a + b : `${a}\n\n${b}`;
}
