import { NEEDS_CREDIT_MESSAGE } from './config';

export type AiErrorCode = 'not-configured' | 'offline' | 'needs-credit' | 'rate-limited' | 'too-large' | 'bad-request' | 'upstream';

/** An AI failure the UI can explain. Never replaced by fake output. */
export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export const NOT_CONFIGURED_MESSAGE =
  'AI isn’t set up: AI_GATEWAY_API_KEY is missing on the server. Add it in .env.local (or Vercel → Environment Variables) and restart.';
export const OFFLINE_MESSAGE = 'You’re offline — AI features need a connection. Your notes still work and save on this device.';

interface ErrorLike {
  statusCode?: number;
  status?: number;
  message?: string;
  errors?: ErrorLike[];
  lastError?: ErrorLike;
  cause?: unknown;
}

/** Map an AI SDK / gateway error to a user-facing AiError (server side). */
export function classifyGatewayError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const e = (err ?? {}) as ErrorLike;
  const inner = e.lastError ?? e.errors?.[e.errors.length - 1] ?? e;
  const status = inner.statusCode ?? inner.status ?? e.statusCode ?? e.status;
  const text = `${inner.message ?? ''} ${e.message ?? ''}`;
  if (status === 402 || status === 403 || /free tier|credit|top-up|insufficient funds/i.test(text)) {
    return new AiError('needs-credit', NEEDS_CREDIT_MESSAGE);
  }
  if (status === 401 || /api key|unauthori[sz]ed|authentication/i.test(text)) {
    return new AiError('not-configured', 'The AI Gateway rejected the key. Check AI_GATEWAY_API_KEY on the server.');
  }
  if (status === 429 || /rate limit/i.test(text)) {
    return new AiError('rate-limited', 'The AI Gateway is busy or rate-limited right now. Try again in a minute.');
  }
  if (status === 413) return new AiError('too-large', 'That file is too large to send to the AI.');
  if (status === 400) return new AiError('bad-request', `The AI couldn’t handle that request: ${short(text)}`);
  return new AiError('upstream', `The AI service didn’t answer: ${short(text) || 'unknown error'}`);
}

function short(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, 220);
}
