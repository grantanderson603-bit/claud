/**
 * Request/response shapes shared by the browser client and the /api/ai routes.
 */
import type { ModelMessage } from 'ai';

export type { ModelMessage };

export interface ContextNote {
  id: string;
  title: string;
  markdown: string;
  updated_at: string;
  collections: string[];
}

export interface ContextCollection {
  id: string;
  name: string;
  description: string;
  noteTitles: { id: string; title: string }[];
}

export interface ChatContext {
  /** The note open in the editor (shown as a removable chip). */
  openNote: ContextNote | null;
  notes: ContextNote[];
  collections: ContextCollection[];
  aboutMe: string | null;
  /** ISO time on the user's device, for "last two weeks" style questions. */
  now: string;
  timeZone: string;
}

export interface ChatStepRequest {
  model: string;
  messages: ModelMessage[];
  context: ChatContext;
}

/** One NDJSON line streamed back by /api/ai/chat. */
export type ChatStreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool-call'; toolCallId: string; toolName: string; input: unknown }
  | { type: 'finish'; finishReason: string }
  | { type: 'error'; code: string; message: string };

export interface CleanUpRequest {
  title: string;
  markdown: string;
  instructions?: string;
  /** The last Clean Up result; Refine builds on it. */
  previous?: string;
}
export interface CleanUpResponse {
  markdown: string;
}

export interface OrganizeRequest {
  notes: { id: string; title: string; text: string; collections: string[] }[];
  collections: { name: string; description: string }[];
}
export interface OrganizeAssignment {
  noteId: string;
  collections: string[];
}
export interface OrganizeResponse {
  assignments: OrganizeAssignment[];
}

export type VoiceMode = 'new' | 'existing' | 'incorporate' | 'refine';
export interface VoiceSegmentOut {
  speaker: string;
  start: number;
  end: number;
  text: string;
}
export interface VoiceRequestMeta {
  mode: VoiceMode;
  note: { title: string; markdown: string } | null;
  /** For incorporate/refine without new audio. */
  transcript?: VoiceSegmentOut[];
  instructions?: string;
  /** The last proposal, when refining a review. */
  previous?: { title: string; markdown: string };
}
export interface VoiceResponse {
  intent: 'brain-dump' | 'meeting' | 'edit';
  title: string;
  markdown: string;
  transcript: VoiceSegmentOut[];
}

export interface UnderstandResponse {
  kind: 'image' | 'pdf';
  /** Image: all text + description. PDF: per-page text joined with "--- Page N ---" markers. */
  text: string;
  pageCount: number | null;
  /** Pages past the detailed limit are summarised here. */
  summary: string | null;
}

export interface StatusResponse {
  configured: boolean;
  missing: string[];
  models: { chat: string; text: string; embedding: string };
}
