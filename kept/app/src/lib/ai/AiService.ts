/**
 * Every AI feature goes through this interface.
 *  - GatewayAiService (gatewayClient.ts) calls Kept's /api/ai routes, which call
 *    the Vercel AI Gateway.
 *  - UnconfiguredAiService is used when the server has no AI_GATEWAY_API_KEY:
 *    every call fails with a clear setup message. There is never fake output.
 * Tests replace the HTTP layer (route mocks) rather than this interface, so no
 * test double ships in production code.
 */
import type {
  ChatStepRequest, ChatStreamEvent, CleanUpRequest, CleanUpResponse, OrganizeRequest, OrganizeResponse, UnderstandResponse, VoiceRequestMeta,
  VoiceResponse,
} from './protocol';
import { AiError, NOT_CONFIGURED_MESSAGE } from './errors';

export type AiState = 'ready' | 'not-configured' | 'offline' | 'checking';

export interface ChatStepResult {
  text: string;
  toolCalls: { toolCallId: string; toolName: string; input: unknown }[];
  finishReason: string;
}

export interface UnderstandInput {
  name: string;
  mime: string;
  /** Small files are uploaded directly… */
  blob?: Blob;
  /** …large ones are fetched by the server from a short-lived signed Storage URL. */
  url?: string;
}

export interface AiService {
  readonly state: AiState;
  readonly available: boolean;
  /** Why AI is unavailable, in plain words (null when ready). */
  readonly message: string | null;
  /** One model step of a chat turn; streams text through onEvent. Tools run in the browser. */
  chatStep(req: ChatStepRequest, onEvent: (e: ChatStreamEvent) => void, signal?: AbortSignal): Promise<ChatStepResult>;
  embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
  cleanUp(req: CleanUpRequest): Promise<CleanUpResponse>;
  autoOrganize(req: OrganizeRequest): Promise<OrganizeResponse>;
  voice(audio: Blob | null, meta: VoiceRequestMeta): Promise<VoiceResponse>;
  understand(input: UnderstandInput): Promise<UnderstandResponse>;
}

export { AiError };

/** Kept-specific alias kept for older imports. */
export class AiNotConfiguredError extends AiError {
  constructor(feature = 'AI') {
    super('not-configured', `${feature}: ${NOT_CONFIGURED_MESSAGE}`);
    this.name = 'AiNotConfiguredError';
  }
}

/** Used when the server has no AI_GATEWAY_API_KEY: every call fails loudly. */
export class UnconfiguredAiService implements AiService {
  readonly state: AiState = 'not-configured';
  readonly available = false;
  readonly message = NOT_CONFIGURED_MESSAGE;
  async chatStep(): Promise<ChatStepResult> {
    throw new AiNotConfiguredError('Chat');
  }
  async embed(): Promise<number[][]> {
    throw new AiNotConfiguredError('Deep Search');
  }
  async cleanUp(): Promise<CleanUpResponse> {
    throw new AiNotConfiguredError('Clean Up');
  }
  async autoOrganize(): Promise<OrganizeResponse> {
    throw new AiNotConfiguredError('Auto-organize');
  }
  async voice(): Promise<VoiceResponse> {
    throw new AiNotConfiguredError('Voice Mode');
  }
  async understand(): Promise<UnderstandResponse> {
    throw new AiNotConfiguredError('PDF & image understanding');
  }
}
