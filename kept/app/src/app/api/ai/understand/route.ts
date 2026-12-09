import { understand } from '@/lib/ai/server/handlers';
import { errorResponse } from '@/lib/ai/server/http';
import { AiError } from '@/lib/ai/errors';
import { LIMITS } from '@/lib/ai/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * multipart/form-data with `file` (small files), or JSON { url, mime, name } for
 * large files already in Supabase Storage (a short-lived signed URL).
 */
export async function POST(req: Request) {
  try {
    if ((req.headers.get('content-type') ?? '').includes('application/json')) {
      const { url, mime, name } = (await req.json()) as { url: string; mime: string; name: string };
      const u = new URL(url);
      if (u.protocol !== 'https:') throw new AiError('bad-request', 'Only https file links are accepted.');
      return Response.json(await understand({ data: u, mediaType: mime, name }));
    }
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new AiError('bad-request', 'No file was uploaded.');
    if (file.size > LIMITS.maxFileBytes) throw new AiError('too-large', 'Files up to 25 MB can be understood.');
    const name = String(form.get('name') ?? '') || (file instanceof File ? file.name : 'file');
    const mediaType = String(form.get('mime') ?? '') || file.type;
    return Response.json(await understand({ data: new Uint8Array(await file.arrayBuffer()), mediaType, name }));
  } catch (e) {
    return errorResponse(e);
  }
}
