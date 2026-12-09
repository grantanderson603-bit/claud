import { AiError, classifyGatewayError } from '../errors';

const STATUS: Record<string, number> = {
  'not-configured': 503,
  offline: 503,
  'needs-credit': 402,
  'rate-limited': 429,
  'too-large': 413,
  'bad-request': 400,
  upstream: 502,
};

/** JSON error body the browser client turns back into an AiError. */
export function errorResponse(e: unknown): Response {
  const err = e instanceof AiError ? e : classifyGatewayError(e);
  return Response.json({ error: { code: err.code, message: err.message } }, { status: STATUS[err.code] ?? 500 });
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AiError('bad-request', 'The request body was not valid JSON.');
  }
}
