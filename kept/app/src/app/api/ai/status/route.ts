import { aiStatus } from '@/lib/ai/server/handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(aiStatus(), { headers: { 'cache-control': 'no-store' } });
}
