// 모든 세션의 힌트를 모아 본다(어느 과업·화면에서 어떤 힌트를 줬는지). ?format=csv 면 내려받기.
import { toCsv } from '@/lib/metrics';
import { db, json, guard } from '@/lib/server';

export const GET = guard(async (req) => {
  const hints = await (await db()).hints();
  if (new URL(req.url).searchParams.get('format') !== 'csv') return json({ hints });
  const csv = toCsv(['at', 'participant', 'session', 'role', 'task', 'screen', 'sent', 'text'],
    hints.map((h) => [h.at, h.label, h.session, h.role, h.task, h.screen, h.sent ? 'sent' : 'log_only', h.text]));
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="hints.csv"', 'Cache-Control': 'no-store' } });
});
