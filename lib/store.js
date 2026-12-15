// SQLite 저장소. 단일 인스턴스 전제(PRD 7장).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createState, roleOf, apply, Blocked, ACTION_ROLE, TASKS } from './domain.js';

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 화면 기록 보관 1달
export const sha256 = (v) => createHash('sha256').update(String(v)).digest('hex');
const digits = (n) => Array.from({ length: n }, () => randomInt(10)).join('');
const iso = () => new Date().toISOString();
const newSecrets = () => ({ pin: digits(4), code: digits(6), qr: digits(16) });

export function openStore(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, label TEXT, token_hash TEXT UNIQUE, status TEXT, consent_record INTEGER, briefed INTEGER,
      running INTEGER, state TEXT, secrets TEXT, score TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, task TEXT, actor TEXT, type TEXT, detail TEXT, at TEXT);
    CREATE TABLE IF NOT EXISTS observations (session_id TEXT, task TEXT, run TEXT, seq INTEGER, t INTEGER, created_at INTEGER, data TEXT,
      PRIMARY KEY (session_id, run, seq));
  `);
  const q = (sql) => db.prepare(sql);
  const row = (r) => r && ({
    id: r.id, label: r.label, status: r.status, consentRecord: r.consent_record === null ? null : !!r.consent_record,
    briefed: !!r.briefed, running: !!r.running, state: JSON.parse(r.state), secrets: JSON.parse(r.secrets),
    score: JSON.parse(r.score), createdAt: r.created_at, role: roleOf(JSON.parse(r.state).task), task: JSON.parse(r.state).task,
  });

  const store = {
    db,
    get: (id) => row(q('SELECT * FROM sessions WHERE id=?').get(id)),
    byToken: (token) => row(q('SELECT * FROM sessions WHERE token_hash=?').get(sha256(token))),
    list: () => q('SELECT * FROM sessions ORDER BY created_at DESC').all().map(row),
    log(s, actor, type, detail = {}) {
      q('INSERT INTO events (session_id,task,actor,type,detail,at) VALUES (?,?,?,?,?,?)').run(s.id, s.task, actor, type, JSON.stringify(detail), iso());
    },
    events: (id) => q('SELECT * FROM events WHERE session_id=? ORDER BY id').all(id).map((e) => ({ ...e, detail: JSON.parse(e.detail) })),
    create(task, label = '') {
      const id = randomBytes(8).toString('hex'); const token = randomBytes(24).toString('base64url');
      q('INSERT INTO sessions VALUES (?,?,?,?,NULL,0,1,?,?,?,?)').run(id, String(label).slice(0, 40), sha256(token), 'active',
        JSON.stringify(createState(task)), JSON.stringify(newSecrets()), '{}', iso());
      store.log(store.get(id), 'admin', 'session_created');
      return { id, token };
    },
    reissue(id) {
      const token = randomBytes(24).toString('base64url');
      q("UPDATE sessions SET token_hash=?, status='active' WHERE id=?").run(sha256(token), id);
      return token;
    },
    setStatus: (id, status) => q('UPDATE sessions SET status=? WHERE id=?').run(status, id),
    consent(s, record) {
      q('UPDATE sessions SET briefed=1, consent_record=? WHERE id=?').run(record ? 1 : 0, s.id);
      store.log(s, 'participant', 'briefing_done', { screenRecord: !!record });
    },
    action(s, actor, type, payload) {
      // 참가자는 자기 역할의 동작만, 관리자 대행은 모든 역할. 규칙 검사는 동일.
      try {
        if (actor === 'participant' && ACTION_ROLE[type] !== s.role) throw new Blocked('forbidden');
        const next = apply(s.state, s.secrets, type, payload);
        q('UPDATE sessions SET state=? WHERE id=?').run(JSON.stringify(next), s.id);
        store.log(s, actor, type, {});
        return next;
      } catch (e) {
        if (e instanceof Blocked) store.log(s, actor, `${String(type).slice(0, 30)}_blocked`, { reason: e.code });
        throw e;
      }
    },
    setTask(s, task) {
      if (!TASKS[s.role].includes(task)) throw new Blocked('unknown_task');
      q("UPDATE sessions SET state=?, secrets=?, running=1, score='{}' WHERE id=?").run(JSON.stringify(createState(task)), JSON.stringify(newSecrets()), s.id);
      store.log({ ...s, task }, 'admin', 'task_start');
    },
    finishTask(s, score = {}) {
      q('UPDATE sessions SET running=0, score=? WHERE id=?').run(JSON.stringify(score), s.id);
      store.log(s, 'admin', 'task_finish', score);
    },
    hint(s, text) { store.log(s, 'admin', 'task_hint', { text: String(text ?? '').slice(0, 200) }); },
    canRecord: (s) => s.consentRecord === true && s.running && s.status === 'active',
    record(s, run, list) {
      if (!store.canRecord(s)) return 0;
      const ins = q('INSERT OR IGNORE INTO observations VALUES (?,?,?,?,?,?,?)');
      let n = 0;
      for (const e of list) {
        if (!Number.isInteger(e?.seq) || !Number.isFinite(e?.t) || !['snap', 'tap', 'scroll', 'end'].includes(e.kind)) continue;
        const data = JSON.stringify({ ...e, run, task: s.task });
        if (data.length > 200_000) continue;
        n += Number(ins.run(s.id, s.task, run, e.seq, e.t, Date.now(), data).changes);
      }
      return n;
    },
    recording: (id, task) => q(`SELECT data FROM observations WHERE session_id=? ${task ? 'AND task=?' : ''} ORDER BY t, seq`).all(...(task ? [id, task] : [id])).map((r) => JSON.parse(r.data)),
    // 실시간 보기용: cursor 이후에 저장된 것만
    recordingAfter(id, cursor = 0) {
      const rows = q('SELECT rowid AS r, data FROM observations WHERE session_id=? AND rowid>? ORDER BY rowid LIMIT 500').all(id, cursor);
      return { events: rows.map((x) => JSON.parse(x.data)), cursor: rows.at(-1)?.r ?? cursor, more: rows.length === 500 };
    },
    deleteRecording: (id) => q('DELETE FROM observations WHERE session_id=?').run(id),
    purge: (now = Date.now()) => Number(q('DELETE FROM observations WHERE created_at < ?').run(now - RETENTION_MS).changes),
  };
  store.purge();
  return store;
}
