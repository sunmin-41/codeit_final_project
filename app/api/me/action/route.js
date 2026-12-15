import { db, participant, body, json, fail, guard } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  if (!s.briefed) return fail(409, 'briefing_required');
  const { type, payload } = await body(req);
  const store = await db();
  // 미션 넘기기: 완료가 확인된 경우(또는 확인 미션의 '확인했어요')만 서버가 받아 준다.
  if (type === 'mission_next') await store.advance(s, 'participant', payload?.via === 'self' ? 'self' : 'auto');
  else await store.action(s, 'participant', type, payload || {});
  return json({ ok: true });
});
