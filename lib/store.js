// 저장소: 로컬에서는 SQLite 파일, 배포에서는 Turso. 서버가 여러 대여도 되도록 상태는 모두 DB 에 둔다.
import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createState, roleOf, apply, Blocked, ACTION_ROLE, TASKS, nextTask, missionComplete, canSelfReport } from './domain.js';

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

  const run = (sql, ...args) => client.execute({ sql, args });
  const all = async (sql, ...args) => (await run(sql, ...args)).rows;
  const row = (r) => {
    if (!r) return null;
    const state = JSON.parse(r.state);
    const s = {
      id: r.id, label: r.label, status: r.status, consentRecord: r.consent_record === null ? null : !!r.consent_record,
      briefed: !!r.briefed, running: !!r.running, state, secrets: JSON.parse(r.secrets),
      score: JSON.parse(r.score), createdAt: r.created_at, role: roleOf(state.task), task: state.task, seenAt: Number(r.seen_at || 0),
    };
    Object.defineProperty(s, 'rawState', { value: r.state }); // 동시 수정 확인용(응답에는 안 나감)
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
      await run('INSERT INTO sessions (id,label,token_hash,status,consent_record,briefed,running,state,secrets,score,created_at) VALUES (?,?,?,?,NULL,0,1,?,?,?,?)',
        id, String(label ?? '').slice(0, 40), sha256(token), 'active', JSON.stringify(createState(task)), JSON.stringify(newSecrets()), '{}', iso());
      await store.log({ id, task }, 'admin', 'session_created');
      return { id, token };
    },
    async reissue(id) {
      const token = randomBytes(24).toString('base64url');
      await run("UPDATE sessions SET token_hash=?, status='active' WHERE id=?", sha256(token), id);
      return token;
    },
    setStatus: (id, status) => run('UPDATE sessions SET status=? WHERE id=?', status, id),
    async touch(s, now = Date.now()) {
      if (now - s.seenAt > 3000) await run('UPDATE sessions SET seen_at=? WHERE id=?', now, s.id);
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
    /**
     * 다음 미션으로. 참가자는 미션을 마쳤을 때(확인 미션은 '확인했어요')만, 진행자는 언제든.
     * 같은 상태에서 한 번만 넘어가도록 이전 상태를 조건으로 건다(두 번 눌러도 한 칸).
     * PIN·코드는 진행자가 이미 알려 줬으므로 그대로 둔다.
     */
    async advance(s, actor, via, score = {}) {
      const st = s.state;
      if (st.finished) throw new Blocked('already_finished');
      if (actor === 'participant' && !(missionComplete(st) || (via === 'self' && canSelfReport(st)))) throw new Blocked('mission_incomplete');
      const next = nextTask(st.task);
      const nextState = next ? createState(next) : { ...st, finished: true };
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
    // 진행자 → 참가자 메시지. 이벤트로 남겨 타임라인·events.csv 에도 나온다.
    chat: async (s, text) => {
      const msg = String(text ?? '').trim().slice(0, 300);
      if (!msg) throw new Blocked('empty_message');
      return store.log(s, 'admin', 'chat', { text: msg });
    },
    messages: async (id) => (await all("SELECT id, detail, at FROM events WHERE session_id=? AND type='chat' ORDER BY id DESC LIMIT 30", id))
      .reverse().map((e) => ({ id: Number(e.id), text: JSON.parse(e.detail).text, at: e.at })),
    hint: (s, text) => store.log(s, 'admin', 'task_hint', { text: String(text ?? '').slice(0, 200) }),
    canRecord: (s) => s.consentRecord === true && s.running && s.status === 'active',
    async record(s, runId, list) {
      if (!store.canRecord(s)) return 0;
      const inserts = [];
      for (const e of list) {
        if (!Number.isInteger(e?.seq) || !Number.isFinite(e?.t) || !['snap', 'tap', 'scroll', 'end'].includes(e.kind)) continue;
        const data = JSON.stringify({ ...e, run: runId, task: s.task });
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
    deleteRecording: (id) => run('DELETE FROM observations WHERE session_id=?', id),
    purge: async (now = Date.now()) => (await run('DELETE FROM observations WHERE created_at < ?', now - RETENTION_MS)).rowsAffected,
    // 요청마다 부르되 실제 삭제는 1시간에 한 번
    async purgeSometimes(now = Date.now()) {
      if (now - purgedAt > 3_600_000) { purgedAt = now; await store.purge(now); }
    },
  };
  return store;
}
