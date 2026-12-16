import { publicState } from '@/lib/domain';
import { db, isOnline, body, json, fail, guard } from '@/lib/server';

export const GET = guard(async (_req, { params }) => {
  const store = await db();
  const s = await store.get((await params).id);
  if (!s) return fail(404, 'not_found');
  return json({ session: { ...s, state: publicState(s.state) }, events: await store.events(s.id), online: isOnline(s) });
});

export const POST = guard(async (req, { params }) => {
  const store = await db();
  const s = await store.get((await params).id);
  if (!s) return fail(404, 'not_found');
  const b = await body(req, 5000);
  let out = {};
  if (b.op === 'proxy') await store.proxy(s, b.id, b.input); // 대리 작업(lib/proxy.js)
  else if (b.op === 'fault') await store.fault(s, String(b.key), !!b.on); // 실패 스위치 켜기/끄기
  else if (b.op === 'task') await store.setTask(s, b.task);
  else if (b.op === 'finish') await store.finishTask(s, b.score || {});
  else if (b.op === 'success') await store.advance(s, 'admin', 'admin_success', { ...(b.score || {}), outcome: b.score?.outcome === 'assisted' ? 'assisted' : 'independent' }); // 진행자가 성공 처리(참가자에게 '미션 완료!')
  else if (b.op === 'next') await store.advance(s, 'admin', b.score?.outcome === 'failed' ? 'admin_failed' : 'admin', b.score || {});
  else if (b.op === 'score') await store.score(s, b.task, b.score || {});
  else if (b.op === 'hint') await store.chat(s, b.text, 'hint'); // 힌트는 참가자에게 보내고 따로 남긴다
  else if (b.op === 'chat') await store.chat(s, b.text, 'chat');
  else if (b.op === 'disable') { await store.setStatus(s.id, 'disabled'); await store.log(s, 'admin', 'session_disabled'); }
  else if (b.op === 'reissue') { out = { path: `/join?token=${await store.reissue(s.id)}` }; await store.log(s, 'admin', 'link_reissued'); }
  else return fail(400, 'bad_request');
  return json({ ok: true, ...out });
});

// 세션 삭제(화면 기록·메시지·힌트·평가까지 모두)
export const DELETE = guard(async (_req, { params }) => {
  const n = await (await db()).remove((await params).id);
  return n ? json({ ok: true }) : fail(404, 'not_found');
});
