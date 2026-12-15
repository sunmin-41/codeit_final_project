import { db, participant, body, json, fail, guard } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  if (!s.briefed) return fail(409, 'briefing_required');
  const { type, payload } = await body(req);
  // 미션 완료 조건을 채우면 서버가 바로 다음 미션으로 넘긴다(store.action 안에서).
  await (await db()).action(s, 'participant', type, payload || {});
  return json({ ok: true });
});
