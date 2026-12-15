import { db, participant, body, json, fail, guard, bus } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  if (!db().canRecord(s)) return json({ recording: false });
  const { run, events } = await body(req);
  if (typeof run !== 'string' || !Array.isArray(events)) return fail(400, 'bad_request');
  db().record(s, run.slice(0, 40), events.slice(0, 100));
  bus.emit('msg', { id: s.id, type: 'obs' });
  return json({ recording: true });
});
