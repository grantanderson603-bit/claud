import { cleanUp } from '@/lib/ai/server/handlers';
import { errorResponse, readJson } from '@/lib/ai/server/http';
import type { CleanUpRequest } from '@/lib/ai/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    return Response.json(await cleanUp(await readJson<CleanUpRequest>(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
