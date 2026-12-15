'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Heatmap } from '@/components/Recording';
import { TASKS } from '@/lib/domain';

export default function Admin() {
  const { L } = useLang();
  const [sessions, setSessions] = useState(null);
  const [login, setLogin] = useState(false);
  const [pw, setPw] = useState(''); const [error, setError] = useState('');
  const [task, setTask] = useState('P1'); const [label, setLabel] = useState(''); const [link, setLink] = useState('');
  const [heat, setHeat] = useState(null);
  const load = useCallback(async () => {
    try { setSessions((await api('/api/admin/sessions')).sessions); setLogin(false); } catch (e) { if (e.status === 401) setLogin(true); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 5000); return () => clearInterval(id); }, [load]);
  const submit = async (e) => {
    e.preventDefault();
    try { await api('/api/admin/login', { method: 'POST', data: { password: pw } }); setError(''); setPw(''); load(); }
    catch (x) { setError(x.code === 'password_unset' ? L('ADMIN_PASSWORDが未設定です', 'ADMIN_PASSWORD 환경 변수를 7자 이상으로 설정하세요') : L('ログインできません', '로그인할 수 없어요')); }
  };
  const create = async () => { const r = await api('/api/admin/sessions', { method: 'POST', data: { task, label } }); setLink(location.origin + r.path); load(); };
  const allHeat = async (role) => {
    const picked = sessions.filter((s) => s.role === role && s.consentRecord);
    const all = await Promise.all(picked.map((s) => api(`/api/admin/sessions/${s.id}/recording`).then((r) => r.events.map((e) => ({ ...e, run: `${s.id}:${e.run}` })))));
    setHeat({ role, events: all.flat().sort((a, b) => a.t - b.t), count: picked.length });
  };
  if (login) return (
    <main className="doc"><LangSwitch className="right" /><h1>{L('UT管理者', 'UT 관리자')}</h1>
      <form onSubmit={submit}><label className="field"><span>{L('パスワード', '비밀번호')}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>{error && <p className="error">{error}</p>}<button className="btn block">{L('ログイン', '로그인')}</button></form>
    </main>
  );
  return (
    <main className="admin">
      <LangSwitch className="right" /><h1>{L('UTセッション', 'UT 세션')}</h1>
      <section className="card controls">
        <select value={task} onChange={(e) => setTask(e.target.value)} aria-label="task">{Object.entries(TASKS).map(([r, ts]) => <optgroup key={r} label={r}>{ts.map((t) => <option key={t}>{t}</option>)}</optgroup>)}</select>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={L('参加者番号', '참가자 번호')} />
        <button className="btn sm" onClick={create}>{L('セッション作成', '세션 만들기')}</button>
        {link && <p className="link">{L('参加者リンク（この場でのみ表示）', '참가자 링크 (지금만 표시)')}: <code>{link}</code></p>}
      </section>
      <section className="card"><table><thead><tr>{[L('参加者', '참가자'), L('役割', '역할'), L('課題', '과업'), L('状態', '상태'), L('画面記録', '화면 기록'), ''].map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
        <tbody>{(sessions || []).map((s) => <tr key={s.id}><td>{s.label || s.id.slice(0, 6)}</td><td>{s.role}</td><td>{s.task}</td><td>{s.status}{s.running ? '' : ' · done'}</td>
          <td>{s.consentRecord === null ? L('案内前', '안내 전') : s.consentRecord ? L('同意', '동의') : L('画面記録未同意', '화면 기록 미동의')}</td><td><Link className="btn sm ghost" href={`/admin/sessions/${s.id}`}>{L('開く', '열기')}</Link></td></tr>)}</tbody></table></section>
      <section className="card"><h2>{L('全参加者のヒートマップ', '전체 참가자 히트맵')}</h2>
        <div className="chips">{Object.keys(TASKS).map((r) => <button key={r} onClick={() => allHeat(r)}>{r}</button>)}</div>
        {heat && <><p className="muted">{heat.count} sessions</p><Heatmap key={heat.role} events={heat.events} role={heat.role} /></>}
      </section>
    </main>
  );
}
