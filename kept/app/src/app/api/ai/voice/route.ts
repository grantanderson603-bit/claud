import { voice } from '@/lib/ai/server/handlers';
import { errorResponse } from '@/lib/ai/server/http';
import { AiError } from '@/lib/ai/errors';
import type { VoiceRequestMeta } from '@/lib/ai/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** multipart/form-data: `meta` (JSON) and an optional `audio` file. */
export async function POST(req: Request) {
  try {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AiError('bad-request', 'Expected a form upload with the recording.');
    }
    const meta = JSON.parse(String(form.get('meta') ?? '{}')) as VoiceRequestMeta;
    const file = form.get('audio');
    const audio = file instanceof Blob && file.size ? { data: new Uint8Array(await file.arrayBuffer()), mediaType: file.type || 'audio/webm' } : null;
    return Response.json(await voice(audio, meta));
  } catch (e) {
    return errorResponse(e);
  }
}
