import { organize } from '@/lib/ai/server/handlers';
import { errorResponse, readJson } from '@/lib/ai/server/http';
import type { OrganizeRequest } from '@/lib/ai/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    return Response.json(await organize(await readJson<OrganizeRequest>(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
