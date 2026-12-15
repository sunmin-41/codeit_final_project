import { db, participant, body, json, fail, guard } from '@/lib/server';

export const POST = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  const b = await body(req);
  if (b.understood !== true) return fail(409, 'consent_required');
  await (await db()).consent(s, b.record === true); // 화면 기록 동의는 선택
  return json({ ok: true });
});
