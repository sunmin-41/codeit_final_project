import { analyze, toCsv } from '@/lib/metrics';
import { db, isAdmin, fail, guard } from '@/lib/server';

export const GET = guard(async (req, { params }) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  const s = db().get((await params).id);
  if (!s) return fail(404, 'not_found');
  const kind = new URL(req.url).searchParams.get('kind');
  const file = (name, type, data) => new Response(data, { headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
  if (kind === 'events') {
    return file(`events_${s.id}.csv`, 'text/csv; charset=utf-8', toCsv(['at', 'task', 'actor', 'type', 'detail'],
      db().events(s.id).map((e) => [e.at, e.task, e.actor, e.type, JSON.stringify(e.detail)])));
  }
  const rec = db().recording(s.id);
  if (kind === 'taps') {
    return file(`taps_${s.id}.csv`, 'text/csv; charset=utf-8', toCsv(['t', 'task', 'screen', 'x', 'y', 'label', 'hit'],
      analyze(rec).taps.map((e) => [new Date(e.t).toISOString(), e.task, e.screen, Math.round(e.x), Math.round(e.y), e.label, e.hit])));
  }
  const byTask = Object.fromEntries([...new Set(rec.map((e) => e.task))].map((task) => {
    const { taps, misses, rapid, ...m } = analyze(rec.filter((e) => e.task === task));
    return [task, { taps: taps.length, misses: misses.length, rapid: rapid.length, ...m }];
  }));
  return file(`metrics_${s.id}.json`, 'application/json', JSON.stringify({ session: s.id, role: s.role, byTask }, null, 2));
});
