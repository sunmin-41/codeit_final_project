import { db, isAdmin, body, json, fail, guard } from '@/lib/server';

const summary = ({ secrets, state, ...s }) => ({ ...s, handover: state.handover.state });
export const GET = guard(async () => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  db().purge();
  return json({ sessions: db().list().map(summary) });
});
export const POST = guard(async (req) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  const { task, label } = await body(req, 2000);
  const { id, token } = db().create(task, label);
  return json({ id, path: `/join?token=${token}` });
});
