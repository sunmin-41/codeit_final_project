import { publicState } from '@/lib/domain';
import { db, isOnline, isAdmin, body, json, fail, guard, notify } from '@/lib/server';

export const GET = guard(async (_req, { params }) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  const s = db().get((await params).id);
  if (!s) return fail(404, 'not_found');
  return json({ session: { ...s, state: publicState(s.state) }, events: db().events(s.id), online: isOnline(s.id) });
});

export const POST = guard(async (req, { params }) => {
  if (!(await isAdmin())) return fail(401, 'admin_only');
  const s = db().get((await params).id);
  if (!s) return fail(404, 'not_found');
  const b = await body(req, 5000);
  let out = {};
  try {
    if (b.op === 'proxy') db().action(s, 'admin', b.type, b.payload || {});
    else if (b.op === 'task') db().setTask(s, b.task);
    else if (b.op === 'finish') db().finishTask(s, b.score || {});
    else if (b.op === 'hint') db().hint(s, b.text);
    else if (b.op === 'disable') { db().setStatus(s.id, 'disabled'); db().log(s, 'admin', 'session_disabled'); }
    else if (b.op === 'reissue') { out = { path: `/join?token=${db().reissue(s.id)}` }; db().log(s, 'admin', 'link_reissued'); }
    else return fail(400, 'bad_request');
  } finally { notify(s.id); }
  return json({ ok: true, ...out });
});
