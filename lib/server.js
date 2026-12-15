// 라우트 핸들러 공용: 저장소, 실시간 버스, 인증.
import { EventEmitter } from 'node:events';
import { createHmac, timingSafeEqual } from 'node:crypto';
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
const same = (a, b) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
export const cookieOpts = (extra) => ({ httpOnly: true, path: '/', secure: process.env.SECURE_COOKIE === '1' || !!process.env.VERCEL, ...extra });

export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (status, error) => json({ error }, status);

// 관리자 확인: 비밀번호 입력 대신 전용 링크의 키를 쓴다. 키가 없거나 짧으면 아무도 들어올 수 없다.
export const ADMIN_DAYS = 30;
const adminKey = () => { const k = process.env.ADMIN_KEY || ''; return k.length >= 24 ? k : ''; };
const sign = (v) => createHmac('sha256', adminKey()).update(v).digest('base64url'); // 서버가 여러 대여도 같은 값
export const checkAdminKey = (v) => !!adminKey() && same(String(v ?? ''), adminKey());
export function adminToken() { const exp = String(Date.now() + ADMIN_DAYS * 86400_000); return `${exp}.${sign(exp)}`; }
export async function isAdmin() {
  const [exp, mac] = ((await cookies()).get('ut_admin')?.value || '').split('.');
  return !!adminKey() && !!mac && same(mac, sign(exp)) && Number(exp) > Date.now();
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
