'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Heatmap } from '@/components/Recording';
import { TASKS, ROLE_NAMES } from '@/lib/domain';
import HintReport from '@/components/HintReport';

export default function Admin() {
  const { L } = useLang();
  const [sessions, setSessions] = useState(null);
  const [task, setTask] = useState('P1'); const [label, setLabel] = useState(''); const [link, setLink] = useState('');
  const [heat, setHeat] = useState(null);
  const [noDb, setNoDb] = useState(false);
  const [hintKey, setHintKey] = useState(0); // 세션을 지우면 힌트 모아보기도 다시 불러온다
  const load = useCallback(async () => {
    try { setSessions((await api('/api/admin/sessions')).sessions); setNoDb(false); } catch (e) { setNoDb(e.code === 'db_unset'); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 5000); return () => clearInterval(id); }, [load]);
  const remove = async (s) => {
    const name = s.label || s.id.slice(0, 6);
    if (!confirm(L(`「${name}」のセッションを削除しますか？\n画面記録・メッセージ・ヒント・評価もすべて削除され、元に戻せません。`, `'${name}' 세션을 삭제할까요?\n화면 기록·메시지·힌트·평가도 모두 지워지며 되돌릴 수 없습니다.`))) return;
    try { await api(`/api/admin/sessions/${s.id}`, { method: 'DELETE' }); } catch { alert(L('削除できませんでした', '삭제하지 못했습니다')); }
    load(); setHintKey((k) => k + 1);
  };
  const move = async (i, d) => { // 세션 순서 바꾸기(▲▼)
    const next = [...sessions]; const j = i + d; if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; setSessions(next);
    try { await api('/api/admin/sessions', { method: 'PATCH', data: { order: next.map((s) => s.id) } }); } catch { alert(L('順番を保存できませんでした', '순서를 저장하지 못했습니다')); }
    load();
  };
  const create = async () => { const r = await api('/api/admin/sessions', { method: 'POST', data: { task, label } }); setLink(location.origin + r.path); load(); };
  const allHeat = async (role) => {
    const picked = sessions.filter((s) => s.role === role && s.consentRecord);
    const all = await Promise.all(picked.map(async (s) => {
      const events = []; let cursor = 0; let more = true;
      while (more) {
        const r = await api(`/api/admin/sessions/${s.id}/recording?after=${cursor}`);
        cursor = r.cursor; more = r.more;
        events.push(...r.events.map((e) => ({ ...e, run: `${s.id}:${e.run}` })));
      }
      return events;
    }));
    setHeat({ role, events: all.flat().sort((a, b) => a.t - b.t), count: picked.length });
  };
  return (
    <main className="admin">
      <LangSwitch className="right" /><h1>{L('UTセッション', 'UT 세션')}</h1>
      {noDb && <p className="error">{L('データベース(Turso)が接続されていません。', '데이터베이스(Turso)가 연결되지 않았습니다.')}</p>}
      <section className="card controls">
        <select value={task} onChange={(e) => setTask(e.target.value)} aria-label="task">{Object.entries(TASKS).map(([r, ts]) => <optgroup key={r} label={L(...ROLE_NAMES[r])}>{ts.map((t) => <option key={t}>{t}</option>)}</optgroup>)}</select>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={L('参加者番号', '참가자 번호')} />
        <button className="btn sm" onClick={create}>{L('セッション作成', '세션 만들기')}</button>
        {link && <p className="link">{L('参加者リンク（この場でのみ表示）', '참가자 링크 (지금만 표시)')}: <code>{link}</code></p>}
      </section>
      <section className="card"><table><thead><tr>{[L('順番', '순서'), L('参加者', '참가자'), L('役割', '역할'), L('課題', '과업'), L('状態', '상태'), L('画面記録', '화면 기록'), L('参加者リンク', '참가자 링크'), ''].map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
        <tbody>{(sessions || []).map((s, i) => <tr key={s.id}><td className="order-cell"><button className="btn sm ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={L('上へ', '위로')}>▲</button><button className="btn sm ghost" disabled={i === sessions.length - 1} onClick={() => move(i, 1)} aria-label={L('下へ', '아래로')}>▼</button></td><td>{s.label || s.id.slice(0, 6)}</td><td>{ROLE_NAMES[s.role] ? L(...ROLE_NAMES[s.role]) : s.role}</td><td>{s.task}</td><td>{s.status}{s.running ? '' : ' · done'}</td>
          <td>{s.consentRecord === null ? L('案内前', '안내 전') : s.consentRecord ? L('同意', '동의') : L('画面記録未同意', '화면 기록 미동의')}</td>
          <td className="link-cell">{s.path
            ? <><code>{location.origin + s.path}</code><button className="btn sm ghost" onClick={() => navigator.clipboard.writeText(location.origin + s.path)}>{L('コピー', '복사')}</button></>
            : <button className="btn sm ghost" onClick={async () => { if (!confirm(L('リンクを再発行しますか？以前のリンクは使えなくなります。', '링크를 재발급할까요? 이전 링크는 더 이상 쓸 수 없습니다.'))) return; await api(`/api/admin/sessions/${s.id}`, { method: 'POST', data: { op: 'reissue' } }); load(); }}>{L('再発行して表示', '재발급해서 표시')}</button>}</td><td className="row-actions"><Link className="btn sm ghost" href={`/admin/sessions/${s.id}`}>{L('開く', '열기')}</Link><button className="btn sm ghost danger" onClick={() => remove(s)}>{L('削除', '삭제')}</button></td></tr>)}</tbody></table></section>
      <section className="card"><h2>💡 {L('ヒントまとめ（全セッション）', '힌트 모아보기 (전체 세션)')}</h2><HintReport key={hintKey} /></section>
      <section className="card"><h2>{L('全参加者のヒートマップ', '전체 참가자 히트맵')}</h2>
        <div className="chips">{Object.keys(TASKS).map((r) => <button key={r} onClick={() => allHeat(r)}>{r}</button>)}</div>
        {heat && <><p className="muted">{heat.count} sessions</p><Heatmap key={heat.role} events={heat.events} role={heat.role} /></>}
      </section>
    </main>
  );
}
