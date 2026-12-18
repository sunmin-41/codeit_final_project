import { db, body, json, guard } from '@/lib/server';

const summary = (row) => { const { secrets, state, seenAt, ...s } = row; return { ...s, handover: state.handover.state, path: row.linkToken ? `/join?token=${row.linkToken}` : null }; };
export const GET = guard(async () => {
  const store = await db();
  return json({ sessions: (await store.list()).map(summary) });
});
export const PATCH = guard(async (req) => {
  const { order } = await body(req, 100_000);
  if (!Array.isArray(order) || !order.every((x) => typeof x === 'string')) return json({ error: 'bad_order' }, 400);
  await (await db()).reorder(order);
  return json({ ok: true });
});
export const POST = guard(async (req) => {
  const { task, label } = await body(req, 2000);
  const { id, token } = await (await db()).create(task, label);
  return json({ id, path: `/join?token=${token}` });
});
