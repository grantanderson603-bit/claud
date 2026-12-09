/**
 * Every model Kept uses, in one place. Plain "provider/model" strings go through
 * the Vercel AI Gateway (one key: AI_GATEWAY_API_KEY).
 *
 * Defaults are models the owner's free-tier gateway account can use (verified
 * live): Gemini 2.5 Flash-Lite for chat, vision, PDFs and audio; Llama 4 Scout
 * for plain text jobs; Gemini embeddings at 1536 dimensions (matches the
 * `vector(1536)` column in Supabase).
 */

export const MODELS = {
  /** Chat with tools, image/PDF understanding, voice transcription. */
  chat: 'google/gemini-2.5-flash-lite',
  vision: 'google/gemini-2.5-flash-lite',
  audio: 'google/gemini-2.5-flash-lite',
  /** Plain text jobs: Clean Up, Auto-organize. */
  text: 'meta/llama-4-scout',
  embedding: 'google/gemini-embedding-001',
} as const;

export const EMBEDDING_DIMENSIONS = 1536;

export interface ChatModelOption {
  id: string;
  label: string;
  /** "free" works on the free gateway tier; "credit" needs AI Gateway credit. */
  tier: 'free' | 'credit';
  /** Approximate context window in tokens (used for the "chat is getting long" warning). */
  contextTokens: number;
}

/** The chat model picker: free models first, then stronger ones that need credit. */
export const CHAT_MODELS: ChatModelOption[] = [
  { id: 'google/gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', tier: 'free', contextTokens: 1_000_000 },
  { id: 'meta/llama-4-scout', label: 'Llama 4 Scout', tier: 'free', contextTokens: 128_000 },
  { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', tier: 'credit', contextTokens: 200_000 },
  { id: 'openai/gpt-5', label: 'GPT-5', tier: 'credit', contextTokens: 400_000 },
  { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', tier: 'credit', contextTokens: 1_000_000 },
];

export const DEFAULT_CHAT_MODEL = MODELS.chat;

export function chatModel(id: string | null | undefined): ChatModelOption {
  return CHAT_MODELS.find((m) => m.id === id) ?? CHAT_MODELS[0];
}

/** Limits that keep requests inside free-tier and serverless budgets. */
export const LIMITS = {
  /** Vercel serverless request bodies max out at 4.5 MB; larger files go by signed URL. */
  directUploadBytes: 4 * 1024 * 1024,
  maxFileBytes: 25 * 1024 * 1024,
  pdfDetailedPages: 100,
  /** Notes per Chat tool call before Kept asks "Would you like me to continue?". */
  chatBatch: 50,
  /** Model steps per chat turn (each step may call tools). */
  chatMaxSteps: 8,
  embedBatch: 64,
  /** Characters of a note sent to Clean Up / Auto-organize. */
  noteChars: 24_000,
  organizeNoteChars: 1_500,
  organizeBatch: 20,
} as const;

export const NEEDS_CREDIT_MESSAGE =
  'This model needs AI Gateway credit — add credit in Vercel → AI Gateway, or pick a free model.';
