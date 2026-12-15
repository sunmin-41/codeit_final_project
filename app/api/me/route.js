import { publicState } from '@/lib/domain';
import { db, participant, json, fail, guard } from '@/lib/server';

export const GET = guard(async (req) => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  const store = await db();
  await store.touch(s, new URL(req.url).searchParams.get('screen')); // 연결 상태·지금 보는 화면(힌트 분석용)
  return json({ id: s.id, role: s.role, task: s.task, running: s.running, briefed: s.briefed, recording: store.canRecord(s), state: publicState(s.state), messages: await store.messages(s.id) });
});
