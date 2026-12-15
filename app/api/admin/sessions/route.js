import { db, body, json, guard } from '@/lib/server';

const summary = ({ secrets, state, seenAt, ...s }) => ({ ...s, handover: state.handover.state });
export const GET = guard(async () => {
  const store = await db();
  await store.purgeSometimes();
  return json({ sessions: (await store.list()).map(summary) });
});
export const POST = guard(async (req) => {
  const { task, label } = await body(req, 2000);
  const { id, token } = await (await db()).create(task, label);
  return json({ id, path: `/join?token=${token}` });
});
