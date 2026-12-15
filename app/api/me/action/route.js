import { db, participant, body, json, fail, guard } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  if (!s.briefed) return fail(409, 'briefing_required');
  const { type, payload } = await body(req);
  await (await db()).action(s, 'participant', type, payload || {});
  return json({ ok: true });
});
