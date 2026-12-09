/**
 * Browser-side AiService that calls Kept's /api/ai routes (which hold the
 * gateway key). Offline → clear "offline" errors; notes keep working locally.
 */
import type { AiService, AiState, ChatStepResult, UnderstandInput } from './AiService';
import { AiError, OFFLINE_MESSAGE, type AiErrorCode } from './errors';
import type {
  ChatStepRequest, ChatStreamEvent, CleanUpRequest, CleanUpResponse, OrganizeRequest, OrganizeResponse, StatusResponse, UnderstandResponse,
  VoiceRequestMeta, VoiceResponse,
} from './protocol';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class GatewayAiService implements AiService {
  readonly state: AiState = 'ready';
  readonly available = true;
  readonly message = null;

  constructor(
    private readonly base = '',
    private readonly fetcher: FetchLike = (i, init) => fetch(i, init),
  ) {}

  private online(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AiError('offline', OFFLINE_MESSAGE);
  }

  private async call(path: string, init: RequestInit): Promise<Response> {
    this.online();
    let res: Response;
    try {
      res = await this.fetcher(`${this.base}/api/ai/${path}`, init);
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      throw new AiError('offline', OFFLINE_MESSAGE);
    }
    if (!res.ok) throw await toError(res);
    return res;
  }

  private async json<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const res = await this.call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    return (await res.json()) as T;
  }

  async chatStep(req: ChatStepRequest, onEvent: (e: ChatStreamEvent) => void, signal?: AbortSignal): Promise<ChatStepResult> {
    const res = await this.call('chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal });
    const out: ChatStepResult = { text: '', toolCalls: [], finishReason: 'unknown' };
    const reader = res.body?.getReader();
    if (!reader) throw new AiError('upstream', 'The chat reply was empty.');
    const dec = new TextDecoder();
    let buf = '';
    const handle = (line: string) => {
      if (!line.trim()) return;
      const e = JSON.parse(line) as ChatStreamEvent;
      if (e.type === 'error') throw new AiError(e.code as AiErrorCode, e.message);
      if (e.type === 'text') out.text += e.delta;
      if (e.type === 'tool-call') out.toolCalls.push({ toolCallId: e.toolCallId, toolName: e.toolName, input: e.input });
      if (e.type === 'finish') out.finishReason = e.finishReason;
      onEvent(e);
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        handle(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    }
    handle(buf);
    return out;
  }

  async embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    if (!texts.length) return [];
    const { embeddings } = await this.json<{ embeddings: number[][] }>('embed', { texts }, signal);
    return embeddings;
  }

  cleanUp(req: CleanUpRequest): Promise<CleanUpResponse> {
    return this.json('cleanup', req);
  }

  autoOrganize(req: OrganizeRequest): Promise<OrganizeResponse> {
    return this.json('organize', req);
  }

  async voice(audio: Blob | null, meta: VoiceRequestMeta): Promise<VoiceResponse> {
    const form = new FormData();
    form.set('meta', JSON.stringify(meta));
    if (audio) form.set('audio', audio, 'recording');
    const res = await this.call('voice', { method: 'POST', body: form });
    return (await res.json()) as VoiceResponse;
  }

  async understand(input: UnderstandInput): Promise<UnderstandResponse> {
    if (input.url) return this.json('understand', { url: input.url, mime: input.mime, name: input.name });
    if (!input.blob) throw new AiError('bad-request', 'No file to understand.');
    const form = new FormData();
    form.set('file', input.blob, input.name);
    form.set('name', input.name);
    form.set('mime', input.mime);
    const res = await this.call('understand', { method: 'POST', body: form });
    return (await res.json()) as UnderstandResponse;
  }
}

async function toError(res: Response): Promise<AiError> {
  try {
    const body = (await res.json()) as { error?: { code?: AiErrorCode; message?: string } };
    if (body.error?.message) return new AiError(body.error.code ?? 'upstream', body.error.message);
  } catch {
    /* not JSON */
  }
  if (res.status === 413) return new AiError('too-large', 'That file is too large to send to the AI.');
  return new AiError('upstream', `The AI service answered ${res.status}.`);
}

/** Ask the server whether AI is configured (without revealing any key). */
export async function fetchAiStatus(base = ''): Promise<StatusResponse | null> {
  try {
    const res = await fetch(`${base}/api/ai/status`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as StatusResponse;
  } catch {
    return null;
  }
}
