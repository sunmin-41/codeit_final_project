'use client';
// 모든 세션의 힌트 모아보기: 과업·화면별로 어떤 힌트를 줬는지 한꺼번에 본다.
import { useEffect, useState } from 'react';
import { api } from './api';
import { useLang } from './Lang';
import { TASKS, ROLE_NAMES } from '@/lib/domain';

export default function HintReport() {
  const { L } = useLang();
  const [hints, setHints] = useState(null);
  const [role, setRole] = useState(''); const [task, setTask] = useState(''); const [screen, setScreen] = useState('');
  const load = () => api('/api/admin/hints').then((r) => setHints(r.hints)).catch(() => setHints([]));
  useEffect(() => { load(); }, []);
  if (!hints) return <p className="muted">…</p>;
  const byRole = hints.filter((h) => !role || h.role === role);
  const byTask = byRole.filter((h) => !task || h.task === task);
  const shown = byTask.filter((h) => !screen || h.screen === screen);
  const screens = [...new Set(byTask.map((h) => h.screen || ''))].sort();
  // 과업 × 화면별 개수(많은 순)
  const groups = Object.entries(shown.reduce((m, h) => { const k = `${h.task} · ${h.screen || L('画面不明', '화면 모름')}`; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const pick = (setter, v, reset = []) => { setter(v); reset.forEach((r) => r('')); };
  return (
    <>
      <div className="controls">
        <select value={role} onChange={(e) => pick(setRole, e.target.value, [setTask, setScreen])} aria-label="role"><option value="">{L('全役割', '전체 역할')}</option>{Object.keys(TASKS).map((r) => <option key={r} value={r}>{L(...ROLE_NAMES[r])}</option>)}</select>
        <select value={task} onChange={(e) => pick(setTask, e.target.value, [setScreen])} aria-label="task"><option value="">{L('全課題', '전체 과업')}</option>{(role ? TASKS[role] : Object.values(TASKS).flat()).map((t) => <option key={t}>{t}</option>)}</select>
        <select value={screen} onChange={(e) => setScreen(e.target.value)} aria-label="screen"><option value="">{L('全画面', '전체 화면')}</option>{screens.map((x) => <option key={x} value={x}>{x || L('画面不明', '화면 모름')}</option>)}</select>
        <button className="btn sm ghost" onClick={load}>{L('更新', '새로고침')}</button>
        <a className="btn sm ghost" href="/api/admin/hints?format=csv">hints.csv</a>
      </div>
      <p className="muted">{shown.length} {L('件', '건')} · {new Set(shown.map((h) => h.session)).size} {L('セッション', '세션')}</p>
      {groups.length > 0 && <div className="chips">{groups.map(([k, n]) => <span key={k} className="tag">{k} <b>{n}</b></span>)}</div>}
      <table><thead><tr>{[L('時刻', '시각'), L('参加者', '참가자'), L('課題', '과업'), L('画面', '화면'), L('ヒント', '힌트')].map((x) => <th key={x}>{x}</th>)}</tr></thead>
        <tbody>{shown.map((h) => <tr key={h.id}><td>{new Date(h.at).toLocaleString()}</td><td>{h.label}</td><td>{h.task}</td><td>{h.screen || '—'}</td><td>{h.text}{!h.sent && <small className="muted"> ({L('記録のみ', '기록만')})</small>}</td></tr>)}</tbody></table>
    </>
  );
}
