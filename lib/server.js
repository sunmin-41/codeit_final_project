// 라우트 핸들러 공용: 저장소, 실시간 버스, 인증.
import { EventEmitter } from 'node:events';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { openStore, sha256 } from './store.js';
import { Blocked } from './domain.js';

const g = globalThis;
export function db() {
  if (!g.__utStore) {
    g.__utStore = openStore(process.env.DB_PATH || './data/ut.db');
    setInterval(() => g.__utStore.purge(), 60 * 60 * 1000).unref();
  }
  return g.__utStore;
}
export const bus = (g.__utBus ??= new EventEmitter().setMaxListeners(200));
// 참가자 화면이 마지막으로 확인 신호를 보낸 시각: 관리자 화면의 연결 상태 표시용
export const lastSeen = (g.__utSeen ??= new Map());
export const isOnline = (id) => Date.now() - (lastSeen.get(id) || 0) < 8000;
const secret = (g.__utSecret ??= randomBytes(32));
const sign = (v) => createHmac('sha256', secret).update(v).digest('base64url');
const same = (a, b) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
export const cookieOpts = (extra) => ({ httpOnly: true, path: '/', secure: process.env.SECURE_COOKIE === '1', ...extra });

export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (status, error) => json({ error }, status);

export function checkPassword(pw) {
  const real = process.env.ADMIN_PASSWORD || '';
  if (real.length < 7) return 'unset';
  return same(String(pw ?? ''), real) ? 'ok' : 'wrong';
}
export function adminToken() { const exp = String(Date.now() + 12 * 3600 * 1000); return `${exp}.${sign(exp)}`; }
export async function isAdmin() {
  const [exp, mac] = ((await cookies()).get('ut_admin')?.value || '').split('.');
  return !!mac && same(mac, sign(exp)) && Number(exp) > Date.now();
}
export async function participant() {
  const token = (await cookies()).get('ut_participant')?.value;
  const s = token ? db().byToken(token) : null;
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
    return fail(500, 'server_error');
  }
};
export const notify = (id, type = 'state') => bus.emit('msg', { id, type });
