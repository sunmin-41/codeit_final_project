import { db, isAdmin, json, fail, guard } from '@/lib/server';

export const GET = guard(async (req, { params }) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  db().purge();
  const u = new URL(req.url);
  const { id } = await params;
  if (u.searchParams.has('after')) return json(db().recordingAfter(id, Number(u.searchParams.get('after')) || 0));
  return json({ events: db().recording(id, u.searchParams.get('task')) });
});
export const DELETE = guard(async (_req, { params }) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  db().deleteRecording((await params).id);
  return json({ ok: true });
});
