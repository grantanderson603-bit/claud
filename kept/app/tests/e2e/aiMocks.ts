/**
 * Scripted answers for Kept's /api/ai routes (test-only). The app's real
 * GatewayAiService runs unchanged; only the HTTP responses are scripted.
 */
import type { Page, Request } from '@playwright/test';

export function fakeEmbed(text: string): number[] {
  const v = new Array(1536).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 0;
    for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % 1536] += 1;
  }
  return v;
}

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool-call'; toolCallId: string; toolName: string; input: unknown }
  | { type: 'finish'; finishReason: string }
  | { type: 'error'; code: string; message: string };

interface Body {
  messages?: { role: string; content: unknown }[];
  model?: string;
  context?: { openNote?: { id: string } | null; notes?: { id: string }[] };
  [k: string]: unknown;
}

export interface AiMocks {
  configured?: boolean;
  chat?: (body: Body) => ChatEvent[];
  cleanup?: (body: Body) => { markdown: string };
  organize?: (body: Body) => { assignments: { noteId: string; collections: string[] }[] };
  voice?: (meta: Record<string, unknown>, hasAudio: boolean) => unknown;
  understand?: (req: Request) => unknown;
  embed?: (texts: string[]) => number[][];
}

export interface AiCalls {
  chat: Body[];
  cleanup: Body[];
  organize: Body[];
  voice: { meta: Record<string, unknown>; hasAudio: boolean }[];
  understand: number;
  embed: number;
}

export async function mockAi(page: Page, mocks: AiMocks = {}): Promise<AiCalls> {
  const calls: AiCalls = { chat: [], cleanup: [], organize: [], voice: [], understand: 0, embed: 0 };
  await page.route('**/api/ai/**', async (route) => {
    const req = route.request();
    const name = new URL(req.url()).pathname.replace('/api/ai/', '');
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    switch (name) {
      case 'status':
        return json(200, {
          configured: mocks.configured !== false,
          missing: mocks.configured === false ? ['AI_GATEWAY_API_KEY'] : [],
          models: { chat: 'google/gemini-2.5-flash-lite', text: 'meta/llama-4-scout', embedding: 'google/gemini-embedding-001' },
        });
      case 'embed': {
        calls.embed++;
        const { texts } = req.postDataJSON() as { texts: string[] };
        return json(200, { embeddings: (mocks.embed ?? ((t) => t.map(fakeEmbed)))(texts) });
      }
      case 'chat': {
        const body = req.postDataJSON() as Body;
        calls.chat.push(body);
        const events = mocks.chat?.(body) ?? [{ type: 'text', delta: 'OK' }, { type: 'finish', finishReason: 'stop' }];
        return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: events.map((e) => JSON.stringify(e)).join('\n') + '\n' });
      }
      case 'cleanup': {
        const body = req.postDataJSON() as Body;
        calls.cleanup.push(body);
        return json(200, mocks.cleanup?.(body) ?? { markdown: String(body.markdown) });
      }
      case 'organize': {
        const body = req.postDataJSON() as Body;
        calls.organize.push(body);
        return json(200, mocks.organize?.(body) ?? { assignments: [] });
      }
      case 'voice': {
        const raw = req.postData() ?? '';
        const metaMatch = /name="meta"\r\n\r\n([\s\S]*?)\r\n--/.exec(raw);
        const meta = metaMatch ? (JSON.parse(metaMatch[1]) as Record<string, unknown>) : {};
        const hasAudio = /name="audio"/.test(raw);
        calls.voice.push({ meta, hasAudio });
        return json(200, mocks.voice?.(meta, hasAudio) ?? { intent: 'brain-dump', title: 'Voice note', markdown: 'Nothing said.', transcript: [] });
      }
      case 'understand':
        calls.understand++;
        return json(200, mocks.understand?.(req) ?? { kind: 'image', text: '(no text)', pageCount: null, summary: null });
      default:
        return json(500, { error: { code: 'upstream', message: `unmocked ${name}` } });
    }
  });
  return calls;
}

/** The last tool result in a chat request (what the browser sent back after running a tool). */
export function lastToolResult<T>(body: Body): T | null {
  const last = body.messages?.at(-1);
  if (!last || last.role !== 'tool') return null;
  const parts = last.content as { output: { value: T } }[];
  return parts[0]?.output?.value ?? null;
}
