// 저장소: 로컬에서는 SQLite 파일, 배포에서는 Turso. 서버가 여러 대여도 되도록 상태는 모두 DB 에 둔다.
import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createState, roleOf, apply, Blocked, ACTION_ROLE, TASKS, nextTask, missionComplete, setFault, carryOver } from './domain.js';
import { PROXY_ITEMS, proxyAllowed, macroStep } from './proxy.js';

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 화면 기록 보관 1달
export const sha256 = (v) => createHash('sha256').update(String(v)).digest('hex');
const digits = (n) => Array.from({ length: n }, () => randomInt(10)).join('');
const iso = () => new Date().toISOString();
const newSecrets = () => ({ pin: digits(4), code: digits(6), qr: digits(16) });
const PAGE_BYTES = 1_500_000; // 서버리스 응답 크기 제한을 넘지 않게 나눠 보낸다

export async function openStore({ url, authToken }) {
  if (url.startsWith('file:')) mkdirSync(dirname(resolve(url.slice(5))), { recursive: true });
  const client = createClient({ url, authToken });
  await client.batch([
    `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, label TEXT, token_hash TEXT UNIQUE, status TEXT, consent_record INTEGER, briefed INTEGER,
      running INTEGER, state TEXT, secrets TEXT, score TEXT, created_at TEXT, seen_at INTEGER)`,
    'CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, task TEXT, actor TEXT, type TEXT, detail TEXT, at TEXT)',
    'CREATE INDEX IF NOT EXISTS events_session ON events (session_id)',
    `CREATE TABLE IF NOT EXISTS observations (session_id TEXT, task TEXT, run TEXT, seq INTEGER, t INTEGER, created_at INTEGER, data TEXT,
      PRIMARY KEY (session_id, run, seq))`,
  ], 'write');
  try { await client.execute('ALTER TABLE sessions ADD COLUMN seen_at INTEGER'); } catch { /* 이미 있음 */ }
  try { await client.execute('ALTER TABLE sessions ADD COLUMN screen TEXT'); } catch { /* 이미 있음 */ } // 참가자가 지금 보는 화면
  try { await client.execute('ALTER TABLE sessions ADD COLUMN screen_at INTEGER'); } catch { /* 이미 있음 */ } // 그 화면을 본 시각
  try { await client.execute('ALTER TABLE sessions ADD COLUMN link_token TEXT'); } catch { /* 이미 있음 */ } // 관리자 목록에 참가자 링크를 다시 보여 주기 위한 원문(관리자 API에서만 내보냄)

  const run = (sql, ...args) => client.execute({ sql, args });
  const all = async (sql, ...args) => (await run(sql, ...args)).rows;
  const row = (r) => {
    if (!r) return null;
    const state = JSON.parse(r.state);
    const s = {
      id: r.id, label: r.label, status: r.status, consentRecord: r.consent_record === null ? null : !!r.consent_record,
      briefed: !!r.briefed, running: !!r.running, state, secrets: JSON.parse(r.secrets),
      score: JSON.parse(r.score), createdAt: r.created_at, role: roleOf(state.task), task: state.task, seenAt: Number(r.seen_at || 0), screen: r.screen || null, screenAt: Number(r.screen_at || 0),
    };
    Object.defineProperty(s, 'rawState', { value: r.state }); // 동시 수정 확인용(응답에는 안 나감)
    Object.defineProperty(s, 'linkToken', { value: r.link_token || null }); // 응답에는 관리자 목록에서만 명시적으로 넣는다
    return s;
  };
  const parse = (rows) => rows.map((r) => JSON.parse(r.data));
  let purgedAt = 0;

  const store = {
    close: () => client.close(),
    get: async (id) => row((await all('SELECT * FROM sessions WHERE id=?', id))[0]),
    byToken: async (token) => row((await all('SELECT * FROM sessions WHERE token_hash=?', sha256(token)))[0]),
    list: async () => (await all('SELECT * FROM sessions ORDER BY created_at DESC')).map(row),
    log: (s, actor, type, detail = {}) => run('INSERT INTO events (session_id,task,actor,type,detail,at) VALUES (?,?,?,?,?,?)', s.id, s.task, actor, type, JSON.stringify(detail), iso()),
    events: async (id) => (await all('SELECT id,session_id,task,actor,type,detail,at FROM events WHERE session_id=? ORDER BY id', id))
      .map((e) => ({ id: Number(e.id), task: e.task, actor: e.actor, type: e.type, at: e.at, detail: JSON.parse(e.detail) })),
    async create(task, label = '') {
      const id = randomBytes(8).toString('hex'); const token = randomBytes(24).toString('base64url');
      await run('INSERT INTO sessions (id,label,token_hash,link_token,status,consent_record,briefed,running,state,secrets,score,created_at) VALUES (?,?,?,?,?,NULL,0,1,?,?,?,?)',
        id, String(label ?? '').slice(0, 40), sha256(token), token, 'active', JSON.stringify(createState(task)), JSON.stringify(newSecrets()), '{}', iso());
      await store.log({ id, task }, 'admin', 'session_created');
      return { id, token };
    },
    async reissue(id) {
      const token = randomBytes(24).toString('base64url');
      await run("UPDATE sessions SET token_hash=?, link_token=?, status='active' WHERE id=?", sha256(token), token, id);
      return token;
    },
    setStatus: (id, status) => run('UPDATE sessions SET status=? WHERE id=?', status, id),
    // 참가자 화면이 새로 가져갈 때마다: 연결 상태(3초마다)와 지금 보는 화면(바뀔 때)을 남긴다.
    // 화면을 일정 시간 보는 것이 조건인 미션(P3·P4)도 여기서 확인해 바로 넘긴다.
    async touch(s, screen, now = Date.now()) {
      const sc = typeof screen === 'string' && /^[\w-]{1,60}$/.test(screen) ? screen : s.screen;
      const changed = sc !== s.screen;
      if (changed) await run('UPDATE sessions SET seen_at=?, screen=?, screen_at=? WHERE id=?', now, sc, now, s.id);
      else if (now - s.seenAt > 3000) await run('UPDATE sessions SET seen_at=? WHERE id=?', now, s.id);
      const view = { screen: sc, since: changed ? now : s.screenAt, now };
      if (!s.state.finished && missionComplete(s.state, view)) await store.autoAdvance(s.id, now);
    },
    /** 미션 완료 조건을 채웠으면 바로 다음 미션으로(참가자 화면은 다음 새로고침에서 바뀐다). */
    async autoAdvance(id, now = Date.now()) {
      const s = await store.get(id);
      if (!s || s.state.finished || !missionComplete(s.state, { screen: s.screen, since: s.screenAt, now })) return null;
      try { return await store.advance(s, 'system', 'auto'); } catch (e) { if (e instanceof Blocked) return null; throw e; } // 그 사이 넘어갔으면 그대로
    },
    async consent(s, record) {
      await run('UPDATE sessions SET briefed=1, consent_record=? WHERE id=?', record ? 1 : 0, s.id);
      await store.log(s, 'participant', 'briefing_done', { screenRecord: !!record });
    },
    async action(s, actor, type, payload) {
      // 참가자는 자기 역할의 동작만, 관리자 대행은 모든 역할. 규칙 검사는 동일.
      try {
        if (actor === 'participant' && ACTION_ROLE[type] !== s.role) throw new Blocked('forbidden');
        const next = apply(s.state, s.secrets, type, payload);
        const r = await run('UPDATE sessions SET state=? WHERE id=? AND state=?', JSON.stringify(next), s.id, s.rawState);
        if (!r.rowsAffected) throw new Blocked('conflict'); // 그 사이 다른 쪽에서 바뀜
        await store.log(s, actor, type, {});
        if (missionComplete(next, { screen: s.screen, since: s.screenAt, now: Date.now() })) await store.autoAdvance(s.id); // 조건을 채우면 바로 다음 미션
        return next;
      } catch (e) {
        if (e instanceof Blocked) await store.log(s, actor, `${String(type).slice(0, 30)}_blocked`, { reason: e.code });
        throw e;
      }
    },
    async setTask(s, task) {
      if (!TASKS[s.role].includes(task)) throw new Blocked('unknown_task');
      await run("UPDATE sessions SET state=?, secrets=?, running=1, score='{}' WHERE id=?", JSON.stringify(createState(task)), JSON.stringify(newSecrets()), s.id);
      await store.log({ ...s, task }, 'admin', 'task_start');
    },
    // 진행자 실패 스위치: 켜면 그 단계가 실패, 끄면 성공. 지금 화면은 그대로 두고 다음 시도부터 적용된다.
    async fault(s, key, on) {
      const next = setFault(s.state, key, on);
      const r = await run('UPDATE sessions SET state=? WHERE id=? AND state=?', JSON.stringify(next), s.id, s.rawState);
      if (!r.rowsAffected) throw new Blocked('conflict');
      await store.log(s, 'admin', 'fault', { key, on: !!on });
      return next.faults;
    },
    // 진행자 대리 작업(lib/proxy.js). 단계마다 같은 규칙(apply)을 거치고, 막히면 거기서 멈춘다.
    async proxy(s, id, input) {
      const item = PROXY_ITEMS[id];
      if (!item || !proxyAllowed(s.role, id)) throw new Blocked('unknown_proxy');
      let cur = s; let done = 0;
      if (item.macro) {
        for (let i = 0; i < 10; i += 1) { // 실패 화면에서 되풀이하지 않게 단계 수를 제한
          const next = macroStep(item.macro, cur.state, cur.secrets);
          if (!next) break;
          const before = JSON.stringify([cur.state.auth.step, cur.state.auth.status, cur.state.handover.state]);
          await store.action(cur, 'admin', next[0], next[1]); done += 1;
          cur = await store.get(s.id);
          if (['failed', 'unregistered'].includes(cur.state.auth.status)) break;
          if (cur.state.auth.failure && JSON.stringify([cur.state.auth.step, cur.state.auth.status, cur.state.handover.state]) === before) break; // 실패 스위치로 같은 단계에 머묾
        }
        if (!done) throw new Blocked('nothing_to_do');
      } else {
        for (const [type, payload] of item.steps(cur.state, cur.secrets, String(input ?? '').slice(0, 100))) {
          await store.action(cur, 'admin', type, payload); done += 1; cur = await store.get(s.id);
        }
      }
      await store.log({ ...cur, task: s.task }, 'admin', 'proxy', { id, steps: done }); // 대리 작업으로 미션이 넘어가도 시작한 과업으로 남긴다
    },
    /**
     * 다음 미션으로. 참가자는 미션을 마쳤을 때(확인 미션은 '확인했어요')만, 진행자는 언제든.
     * 같은 상태에서 한 번만 넘어가도록 이전 상태를 조건으로 건다(두 번 눌러도 한 칸).
     * PIN·코드는 진행자가 이미 알려 줬으므로 그대로 둔다.
     */
    async advance(s, actor, via, score = {}) {
      const st = s.state;
      if (st.finished) throw new Blocked('already_finished');
      if (actor === 'participant') throw new Blocked('forbidden'); // 참가자 화면은 넘기지 않는다(조건 충족은 서버가 판단)
      const next = nextTask(st.task);
      const nextState = next ? { ...carryOver(st, createState(next)), prevVia: via } : { ...st, finished: true, prevVia: via }; // 참가자 화면이 넘어간 이유를 안다
      const r = await run(`UPDATE sessions SET state=?, running=?, score=? WHERE id=? AND state=?`, JSON.stringify(nextState), next ? 1 : 0, JSON.stringify(score), s.id, s.rawState);
      if (!r.rowsAffected) throw new Blocked('conflict');
      await store.log(s, actor, 'task_finish', { via, ...score });
      if (next) await store.log({ ...s, task: next }, actor, 'task_start', { via });
      else await store.log(s, actor, 'missions_finished');
      return next;
    },
    // 진행자 평가는 미션이 넘어간 뒤에도 해당 과업 이름으로 남긴다.
    score: (s, task, score = {}) => {
      if (!TASKS[s.role].includes(task)) throw new Blocked('unknown_task');
      return store.log({ ...s, task }, 'admin', 'task_score', score);
    },
    async finishTask(s, score = {}) {
      await run('UPDATE sessions SET running=0, score=? WHERE id=?', JSON.stringify(score), s.id);
      await store.log(s, 'admin', 'task_finish', score);
    },
    // 진행자 → 참가자 메시지. kind: 'chat'(일반) | 'hint'(힌트).
    // 힌트는 'task_hint' 이벤트로 따로 남기고, 보낸 때의 과업·참가자 화면을 함께 적어 나중에 모아 분석한다.
    chat: async (s, text, kind = 'chat') => {
      const msg = String(text ?? '').trim().slice(0, 300);
      if (!msg) throw new Blocked('empty_message');
      if (kind === 'hint') return store.log(s, 'admin', 'task_hint', { text: msg, screen: s.screen, sent: true });
      return store.log(s, 'admin', 'chat', { text: msg, screen: s.screen });
    },
    // 참가자에게 보이는 메시지(일반 + 보낸 힌트). 예전의 '힌트 기록'(보내지 않음)은 빠진다.
    messages: async (id) => (await all("SELECT id, type, detail, at FROM events WHERE session_id=? AND (type='chat' OR (type='task_hint' AND json_extract(detail, '$.sent')=1)) ORDER BY id DESC LIMIT 30", id))
      .reverse().map((e) => ({ id: Number(e.id), kind: e.type === 'chat' ? 'chat' : 'hint', text: JSON.parse(e.detail).text, at: e.at })),
    // 모든 세션의 힌트(분석용)
    hints: async () => (await all("SELECT e.id, e.session_id, s.label, e.task, e.detail, e.at FROM events e LEFT JOIN sessions s ON s.id=e.session_id WHERE e.type='task_hint' ORDER BY e.id"))
      .map((e) => { const d = JSON.parse(e.detail); return { id: Number(e.id), session: e.session_id, label: e.label || String(e.session_id).slice(0, 6), role: roleOf(e.task), task: e.task, screen: d.screen || '', text: d.text, sent: !!d.sent, at: e.at }; }),
    canRecord: (s) => s.consentRecord === true && s.running && s.status === 'active',
    async record(s, runId, list) {
      if (!store.canRecord(s)) return 0;
      const inserts = [];
      for (const e of list) {
        if (!Number.isInteger(e?.seq) || !Number.isFinite(e?.t) || !['snap', 'tap', 'scroll', 'end', 'move'].includes(e.kind)) continue;
        // 마우스 묶음: [경과ms, x, y] 점만 남긴다(데스크톱 참가자)
        const ev = e.kind !== 'move' ? e : { ...e, out: !!e.out, pts: (Array.isArray(e.pts) ? e.pts : []).slice(0, 100)
          .filter((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && p[0] >= 0 && p[0] < 10_000)
          .map(([d, x, y]) => [Math.round(d), Math.round(x), Math.round(y)]) };
        if (ev.kind === 'move' && !ev.pts.length && !ev.out) continue;
        const data = JSON.stringify({ ...ev, run: runId, task: s.task });
        if (data.length > 200_000) continue;
        inserts.push({ sql: 'INSERT OR IGNORE INTO observations (session_id,task,run,seq,t,created_at,data) VALUES (?,?,?,?,?,?,?)', args: [s.id, s.task, runId, e.seq, e.t, Date.now(), data] });
      }
      if (!inserts.length) return 0;
      return (await client.batch(inserts, 'write')).reduce((n, r) => n + r.rowsAffected, 0);
    },
    recording: async (id, task) => parse(await all(`SELECT data FROM observations WHERE session_id=? ${task ? 'AND task=?' : ''} ORDER BY t, seq`, ...(task ? [id, task] : [id]))),
    // cursor 이후에 저장된 것만, 크기 제한 안에서
    async recordingAfter(id, cursor = 0) {
      const rows = await all('SELECT rowid AS r, data FROM observations WHERE session_id=? AND rowid>? ORDER BY rowid LIMIT 200', id, cursor);
      let size = 0; let n = 0;
      while (n < rows.length && (!n || size + rows[n].data.length <= PAGE_BYTES)) size += rows[n++].data.length;
      const page = rows.slice(0, n);
      return { events: parse(page), cursor: n ? Number(page[n - 1].r) : cursor, more: n < rows.length || rows.length === 200 };
    },
    // 세션을 통째로 지운다: 화면 기록·이벤트(메시지·힌트·평가 포함)·세션. 되돌릴 수 없다.
    async remove(id) {
      const r = await client.batch([
        { sql: 'DELETE FROM observations WHERE session_id=?', args: [id] },
        { sql: 'DELETE FROM events WHERE session_id=?', args: [id] },
        { sql: 'DELETE FROM sessions WHERE id=?', args: [id] },
      ], 'write');
      return r[2].rowsAffected;
    },
    deleteRecording: (id) => run('DELETE FROM observations WHERE session_id=?', id),
    purge: async (now = Date.now()) => (await run('DELETE FROM observations WHERE created_at < ?', now - RETENTION_MS)).rowsAffected,
    // 요청마다 부르되 실제 삭제는 1시간에 한 번
    async purgeSometimes(now = Date.now()) {
      if (now - purgedAt > 3_600_000) { purgedAt = now; await store.purge(now); }
    },
  };
  return store;
}
