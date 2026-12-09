/**
 * Server-only AI work. Route handlers in src/app/api/ai/* call these; the live
 * test suite calls them directly. All model calls go through the Vercel AI
 * Gateway using plain "provider/model" strings.
 */
import { embedMany, generateText, jsonSchema, NoObjectGeneratedError, Output, streamText, type ModelMessage, type Tool } from 'ai';
import { EMBEDDING_DIMENSIONS, LIMITS, MODELS, chatModel } from '../config';
import { AiError, NOT_CONFIGURED_MESSAGE, classifyGatewayError } from '../errors';
import { chatInstructions, cleanUpPrompt, organizePrompt, understandPrompt, voicePrompt } from '../prompts';
import { normalizeAssignments, normalizeVoice, parseCleanUp, parseUnderstanding } from '../parse';
import { CHAT_TOOLS } from '../tools';
import type {
  ChatStepRequest, ChatStreamEvent, CleanUpRequest, CleanUpResponse, OrganizeRequest, OrganizeResponse, StatusResponse, UnderstandResponse,
  VoiceRequestMeta, VoiceResponse,
} from '../protocol';

export function aiStatus(): StatusResponse {
  const configured = !!process.env.AI_GATEWAY_API_KEY;
  return {
    configured,
    missing: configured ? [] : ['AI_GATEWAY_API_KEY'],
    models: { chat: MODELS.chat, text: MODELS.text, embedding: MODELS.embedding },
  };
}

export function requireConfigured(): void {
  if (!process.env.AI_GATEWAY_API_KEY) throw new AiError('not-configured', NOT_CONFIGURED_MESSAGE);
}

/**
 * Structured output, leniently: the schema guides the model, but if its JSON
 * doesn't match exactly (a missing field, an extra word around it) we still
 * parse what it wrote and let the normalizers fill gaps — rather than failing.
 */
async function lenientObject<T>(run: () => Promise<T>): Promise<unknown> {
  try {
    return await run();
  } catch (e) {
    if (!NoObjectGeneratedError.isInstance(e) || !e.text) throw e;
    const raw = e.text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) throw e;
    try {
      return JSON.parse(raw.slice(start, end + 1));
    } catch {
      throw e;
    }
  }
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  requireConfigured();
  try {
    return await fn();
  } catch (e) {
    throw classifyGatewayError(e);
  }
}

// ───────────────────────────── chat ─────────────────────────────

function chatTools(): Record<string, Tool> {
  const out: Record<string, Tool> = {};
  for (const [name, spec] of Object.entries(CHAT_TOOLS)) {
    // No `execute`: the browser runs tools against the local notes store.
    out[name] = { description: spec.description, inputSchema: jsonSchema(spec.parameters as Parameters<typeof jsonSchema>[0]) } as Tool;
  }
  return out;
}

/** One model step for a chat turn, streamed as NDJSON events. */
export function chatStream(req: ChatStepRequest, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const line = (e: ChatStreamEvent) => enc.encode(JSON.stringify(e) + '\n');
  return new ReadableStream({
    async start(controller) {
      try {
        requireConfigured();
        const model = chatModel(req.model).id;
        const result = streamText({
          model,
          instructions: chatInstructions(req.context),
          messages: req.messages as ModelMessage[],
          tools: chatTools(),
          maxRetries: 1,
          abortSignal: signal,
        });
        for await (const part of result.stream) {
          if (part.type === 'text-delta') controller.enqueue(line({ type: 'text', delta: part.text }));
          else if (part.type === 'tool-call') controller.enqueue(line({ type: 'tool-call', toolCallId: part.toolCallId, toolName: part.toolName, input: part.input }));
          else if (part.type === 'error') throw part.error;
          else if (part.type === 'finish') controller.enqueue(line({ type: 'finish', finishReason: part.finishReason }));
        }
      } catch (e) {
        if (!signal?.aborted) {
          const err = classifyGatewayError(e);
          controller.enqueue(line({ type: 'error', code: err.code, message: err.message }));
        }
      } finally {
        controller.close();
      }
    },
  });
}

// ───────────────────────────── embeddings ─────────────────────────────

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  return guard(async () => {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += LIMITS.embedBatch) {
      const values = texts.slice(i, i + LIMITS.embedBatch).map((t) => t.slice(0, 8000) || ' ');
      const { embeddings } = await embedMany({ model: MODELS.embedding, values, dimensions: EMBEDDING_DIMENSIONS, maxRetries: 2 });
      out.push(...embeddings);
    }
    return out;
  });
}

// ───────────────────────────── Clean Up ─────────────────────────────

export async function cleanUp(req: CleanUpRequest): Promise<CleanUpResponse> {
  if (!req.markdown.trim()) throw new AiError('bad-request', 'Clean Up needs a note with some content.');
  return guard(async () => {
    const { instructions, prompt } = cleanUpPrompt(req);
    const { text } = await generateText({ model: MODELS.text, instructions, prompt, maxRetries: 2, temperature: 0.2 });
    return { markdown: parseCleanUp(text, req.title) };
  });
}

// ───────────────────────────── Auto-organize ─────────────────────────────

const organizeSchema = jsonSchema<{ assignments: { noteId: string; collections: string[] }[] }>({
  type: 'object',
  properties: {
    assignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: { noteId: { type: 'string' }, collections: { type: 'array', items: { type: 'string' } } },
        required: ['noteId', 'collections'],
      },
    },
  },
  required: ['assignments'],
});

export async function organize(req: OrganizeRequest): Promise<OrganizeResponse> {
  if (!req.notes.length) return { assignments: [] };
  return guard(async () => {
    const { instructions, prompt } = organizePrompt(req);
    const output = await lenientObject(
      async () => (await generateText({ model: MODELS.text, instructions, prompt, output: Output.object({ schema: organizeSchema }), maxRetries: 2, temperature: 0 })).output,
    );
    return { assignments: normalizeAssignments(output, req.notes) };
  });
}

// ───────────────────────────── Voice ─────────────────────────────

const voiceSchema = jsonSchema<{ intent: string; title: string; markdown: string; transcript: { speaker: string; start: number; end: number; text: string }[] }>({
  type: 'object',
  properties: {
    intent: { type: 'string', enum: ['brain-dump', 'meeting', 'edit'] },
    title: { type: 'string', description: 'Short note title' },
    markdown: { type: 'string', description: 'The full proposed note body in Markdown (no title line)' },
    transcript: {
      type: 'array',
      items: {
        type: 'object',
        properties: { speaker: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, text: { type: 'string' } },
        required: ['speaker', 'start', 'end', 'text'],
      },
    },
  },
  required: ['intent', 'title', 'markdown', 'transcript'],
});

export async function voice(audio: { data: Uint8Array; mediaType: string } | null, meta: VoiceRequestMeta): Promise<VoiceResponse> {
  if (!audio && !meta.transcript?.length) throw new AiError('bad-request', 'There is no recording or transcript to work with.');
  return guard(async () => {
    const { instructions, prompt } = voicePrompt(meta, !!audio);
    const content: Exclude<ModelMessage['content'], string> = [{ type: 'text', text: prompt }];
    if (audio) (content as unknown[]).push({ type: 'file', mediaType: audio.mediaType.split(';')[0] || 'audio/webm', data: audio.data });
    const output = await lenientObject(
      async () =>
        (
          await generateText({
            model: MODELS.audio,
            instructions,
            messages: [{ role: 'user', content } as ModelMessage],
            output: Output.object({ schema: voiceSchema }),
            maxRetries: 2,
            temperature: 0.2,
          })
        ).output,
    );
    return normalizeVoice(output, meta.note?.title ?? '', audio ? undefined : meta.transcript);
  });
}

// ───────────────────────────── PDF & image understanding ─────────────────────────────

export async function understand(file: { data: Uint8Array | URL; mediaType: string; name: string }): Promise<UnderstandResponse> {
  const kind = file.mediaType === 'application/pdf' ? 'pdf' : file.mediaType.startsWith('image/') ? 'image' : null;
  if (!kind) throw new AiError('bad-request', 'Only PDFs and images can be understood.');
  return guard(async () => {
    const { text } = await generateText({
      model: MODELS.vision,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: understandPrompt(kind, file.name) },
            { type: 'file', mediaType: file.mediaType, data: file.data, filename: file.name },
          ],
        } as ModelMessage,
      ],
      maxRetries: 2,
      temperature: 0,
    });
    return parseUnderstanding(kind, text);
  });
}
