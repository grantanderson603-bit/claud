import { embedTexts } from '@/lib/ai/server/handlers';
import { errorResponse, readJson } from '@/lib/ai/server/http';
import { AiError } from '@/lib/ai/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { texts } = await readJson<{ texts: string[] }>(req);
    if (!Array.isArray(texts) || texts.length > 256) throw new AiError('bad-request', 'Send 1–256 texts to embed.');
    return Response.json({ embeddings: await embedTexts(texts.map(String)) });
  } catch (e) {
    return errorResponse(e);
  }
}
