/**
 * Every AI feature goes through this interface. P1 ships no AI; the app uses
 * `UnconfiguredAiService`, which fails loudly (never fakes output). P2 adds a
 * gateway-backed implementation (Vercel AI Gateway via the `ai` package, called
 * from Next.js route handlers) and tests use a scripted double.
 */
import type { JSONContent } from '@tiptap/core';
import type { Collection, Note } from '../types';

export interface ChatMessagePart {
  type: 'text' | 'tool-call' | 'tool-result' | 'citation';
  text?: string;
  data?: unknown;
}

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  parts: ChatMessagePart[];
}

export interface ChatRequest {
  chatId: string;
  model: string;
  messages: ChatTurn[];
  context: { noteIds: string[]; collectionIds: string[] };
}

export interface AutoOrganizeResult {
  collectionIds: string[];
  newCollectionNames: string[];
}

export interface CleanUpResult {
  content: JSONContent;
}

export interface VoiceResult {
  intent: 'brain-dump' | 'meeting' | 'edit';
  content: JSONContent;
  transcript: { speaker: string; start: number; end: number; text: string }[];
}

export interface RelatedResult {
  meetingTimeline: Note[];
  related: Note[];
  collections: Collection[];
}

export interface AiService {
  readonly available: boolean;
  /** Streams assistant parts for a chat turn (P2). */
  chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatMessagePart>;
  autoOrganize(noteIds: string[]): Promise<AutoOrganizeResult[]>;
  cleanUp(note: Note, instructions?: string, previous?: JSONContent): Promise<CleanUpResult>;
  transcribeAndApply(audio: Blob, note: Note | null, instructions?: string): Promise<VoiceResult>;
  headsUp(note: Note): Promise<RelatedResult>;
  embed(texts: string[]): Promise<number[][]>;
}

export class AiNotConfiguredError extends Error {
  constructor(feature: string) {
    super(`${feature} needs AI, which arrives in phase 2. Set AI_GATEWAY_API_KEY when it ships.`);
    this.name = 'AiNotConfiguredError';
  }
}

/** The P1 implementation: every call throws a clear, user-visible error. */
export class UnconfiguredAiService implements AiService {
  readonly available = false;
  // eslint-disable-next-line require-yield
  async *chat(): AsyncIterable<ChatMessagePart> {
    throw new AiNotConfiguredError('Chat');
  }
  async autoOrganize(): Promise<AutoOrganizeResult[]> {
    throw new AiNotConfiguredError('Auto-organize');
  }
  async cleanUp(): Promise<CleanUpResult> {
    throw new AiNotConfiguredError('Clean Up');
  }
  async transcribeAndApply(): Promise<VoiceResult> {
    throw new AiNotConfiguredError('Voice Mode');
  }
  async headsUp(): Promise<RelatedResult> {
    throw new AiNotConfiguredError('Heads Up');
  }
  async embed(): Promise<number[][]> {
    throw new AiNotConfiguredError('Deep Search');
  }
}
