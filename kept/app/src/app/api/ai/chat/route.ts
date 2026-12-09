import { chatStream, requireConfigured } from '@/lib/ai/server/handlers';
import { errorResponse, readJson } from '@/lib/ai/server/http';
import type { ChatStepRequest } from '@/lib/ai/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** One chat step, streamed as newline-delimited JSON events. */
export async function POST(req: Request) {
  try {
    requireConfigured();
    const body = await readJson<ChatStepRequest>(req);
    return new Response(chatStream(body, req.signal), {
      headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
