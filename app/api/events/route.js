// SSE: 참가자는 자기 세션만, 관리자는 ?session=ID 로 선택한 세션을 구독.
import { bus, participant, isAdmin, fail } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const wanted = new URL(req.url).searchParams.get('session');
  let id;
  if (wanted) { if (!(await isAdmin())) return fail(401, 'admin_only'); id = wanted; }
  else { const s = await participant(); if (!s) return fail(401, 'no_session'); id = s.id; }
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(c) {
      const send = (t) => { try { c.enqueue(enc.encode(t)); } catch { cleanup(); } };
      const on = (m) => { if (m.id === id) send(`data: ${m.type}\n\n`); };
      const ping = setInterval(() => send(': ping\n\n'), 3000);
      cleanup = () => { clearInterval(ping); bus.off('msg', on); };
      bus.on('msg', on);
      req.signal.addEventListener('abort', () => { cleanup(); try { c.close(); } catch {} });
      send('retry: 1000\ndata: state\n\n');
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
