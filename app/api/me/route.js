import { publicState } from '@/lib/domain';
import { db, lastSeen, participant, json, fail, guard } from '@/lib/server';

export const GET = guard(async () => {
  const s = await participant();
  if (!s) return fail(401, 'no_session');
  lastSeen.set(s.id, Date.now());
  return json({ id: s.id, role: s.role, task: s.task, running: s.running, briefed: s.briefed, recording: db().canRecord(s), state: publicState(s.state) });
});
