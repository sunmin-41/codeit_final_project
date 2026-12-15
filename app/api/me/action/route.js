import { db, participant, body, json, fail, guard, notify } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  if (!s.briefed) return fail(409, 'briefing_required');
  const { type, payload } = await body(req);
  try { db().action(s, 'participant', type, payload || {}); }
  finally { notify(s.id); }
  return json({ ok: true });
});
