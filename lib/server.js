// 라우트 핸들러 공용: 저장소, 참가자 확인. 관리자 화면에는 인증이 없다.
import { cookies } from 'next/headers';
import { openStore } from './store.js';
import { Blocked } from './domain.js';

// Vercel 연동이 접두어를 붙여도 찾는다.
const env = (name) => process.env[name] || Object.entries(process.env).find(([k]) => k.endsWith(`_${name}`))?.[1];

const g = globalThis;
export function db() {
  g.__utStore ??= (async () => {
    let url = env('TURSO_DATABASE_URL');
    if (!url) {
      if (process.env.VERCEL) throw Object.assign(new Error('TURSO_DATABASE_URL is not set'), { code: 'db_unset' });
      url = `file:${process.env.DB_PATH || './data/ut.db'}`;
    }
    const store = await openStore({ url, authToken: env('TURSO_AUTH_TOKEN') });
    await store.purgeSometimes();
    return store;
  })().catch((e) => { g.__utStore = undefined; throw e; });
  return g.__utStore;
}
export const isOnline = (s) => Date.now() - s.seenAt < 8000;
export const cookieOpts = (extra) => ({ httpOnly: true, path: '/', secure: process.env.SECURE_COOKIE === '1' || !!process.env.VERCEL, ...extra });

export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (status, error) => json({ error }, status);

export async function participant() {
  const token = (await cookies()).get('ut_participant')?.value;
  const s = token ? await (await db()).byToken(token) : null;
  return s && s.status === 'active' ? s : null;
}
export async function body(req, max = 1_500_000) {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new Blocked('bad_request');
  const text = await req.text();
  if (text.length > max) throw new Blocked('too_large');
  try { return JSON.parse(text || '{}'); } catch { throw new Blocked('bad_request'); }
}
export const guard = (fn) => async (req, ctx) => {
  try { return await fn(req, ctx); }
  catch (e) {
    if (e instanceof Blocked) return fail(e.code === 'forbidden' ? 403 : 409, e.code);
    console.error(e);
    return e.code === 'db_unset' ? fail(503, 'db_unset') : fail(500, 'server_error');
  }
};
