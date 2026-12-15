import { db, json, fail, guard } from '@/lib/server';

export const GET = guard(async (req, { params }) => {
  const store = await db();
  await store.purgeSometimes();
  const u = new URL(req.url);
  const { id } = await params;
  if (u.searchParams.has('after')) return json(await store.recordingAfter(id, Number(u.searchParams.get('after')) || 0));
  return json({ events: await store.recording(id, u.searchParams.get('task')) });
});
export const DELETE = guard(async (_req, { params }) => {
  await (await db()).deleteRecording((await params).id);
  return json({ ok: true });
});
