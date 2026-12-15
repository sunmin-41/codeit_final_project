'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Player, Heatmap } from '@/components/Recording';
import { TASKS, IMPORTANCE } from '@/lib/domain';
import texts from '@/lib/texts.json';

export default function SessionPage({ params }) {
  const { id } = use(params);
  const { L, lang } = useLang();
  const [data, setData] = useState(null); const [events, setEvents] = useState([]);
  const [tab, setTab] = useState('live'); const [task, setTask] = useState('');
  const [hint, setHint] = useState(''); const [link, setLink] = useState(''); const [message, setMessage] = useState('');
  const [score, setScore] = useState({ outcome: 'independent', safety: '', understanding: '', note: '' });
  const busy = useRef(false); const again = useRef(false); const cursor = useRef(0);
  const pull = useCallback(async () => {
    for (let more = true; more;) {
      const r = await api(`/api/admin/sessions/${id}/recording?after=${cursor.current}`);
      cursor.current = r.cursor; more = r.more;
      if (r.events.length) setEvents((old) => [...old, ...r.events].sort((a, b) => a.t - b.t || a.seq - b.seq));
    }
  }, [id]);
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    do {
      again.current = false;
      try {
        await Promise.all([api(`/api/admin/sessions/${id}`).then(setData), pull()]);
      } catch (e) { if (e.status === 401) location.assign('/admin'); }
    } while (again.current);
    busy.current = false;
  }, [id, pull]);
  useEffect(() => {
    load();
    const es = new EventSource(`/api/events?session=${id}`);
    es.onmessage = load;
    const poll = setInterval(load, 3000);
    return () => { es.close(); clearInterval(poll); };
  }, [id, load]);
  if (!data) return <main className="admin">…</main>;
  const s = data.session;
  const viewTask = task || s.task;
  const recorded = events.filter((e) => e.task === viewTask);
  const send = async (body) => {
    try { const r = await api(`/api/admin/sessions/${id}`, { method: 'POST', data: body }); setMessage(''); if (r.path) setLink(location.origin + r.path); }
    catch (e) { setMessage(`${L('ブロックされました', '차단됨')}: ${e.code}`); }
    load();
  };
  const marks = data.events.filter((e) => e.task === viewTask && (/^task_|_blocked$/.test(e.type) || e.actor === 'admin'))
    .map((e) => ({ id: e.id, t: Date.parse(e.at), label: e.type }));
  const proxy = s.role === 'kiosk' ? ['start_prep', 'handover', 'staff_answer', 'staff_end'] : s.role === 'guardian' ? ['start_prep', 'handover'] : ['staff_end'];
  return (
    <main className="admin">
      <LangSwitch className="right" />
      <Link href="/admin">‹ {L('一覧', '목록')}</Link>
      <h1>{s.label || s.id.slice(0, 6)} · {s.role} · {s.task} <small>{IMPORTANCE[s.task]}</small></h1>
      {s.consentRecord === false && <p className="error">{L('画面記録未同意', '화면 기록 미동의')}</p>}
      <div className="columns">
        <div>
          <div className="chips">
            {[['live', L('リアルタイム', '실시간 보기')], ['replay', L('録画再生', '녹화 재생')], ['heat', L('ヒートマップ', '히트맵')]].map(([v, t]) => <button key={v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>{t}</button>)}
            {tab !== 'live' && <select value={viewTask} onChange={(e) => setTask(e.target.value)} aria-label="task">{TASKS[s.role].map((x) => <option key={x}>{x}</option>)}</select>}
          </div>
          {tab === 'live' && <Player key="live" events={events.filter((e) => e.task === s.task)} role={s.role} marks={[]} live connected={data.online} />}
          {tab === 'replay' && <Player key={viewTask} events={recorded} role={s.role} marks={marks} />}
          {tab === 'heat' && <Heatmap key={viewTask} events={recorded} role={s.role} />}
        </div>
        <aside>
          <section className="card"><h3>{L('テスト用の番号（参加者に伝える）', '테스트용 번호 (참가자에게 알려주기)')}</h3><p>PIN <b>{s.secrets.pin}</b> · CODE <b>{s.secrets.code}</b></p></section>
          <section className="card"><h3>{L('課題の進行', '과업 진행')}</h3>
            <p className="hint">{L('参加者に口頭で伝える', '참가자에게 말로 전달')}<br /><b>{texts.ja[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</b>{lang === 'ko' && <><br />{texts.ko[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</>}</p>
            <div className="chips">{TASKS[s.role].map((x) => <button key={x} className={s.task === x ? 'on' : ''} onClick={() => { if (confirm(L(`${x}を開始しますか？状態は初期化されます`, `${x} 과업을 시작할까요? 화면 상태가 초기화됩니다`))) { setTask(''); send({ op: 'task', task: x }); } }}>{x}</button>)}</div>
            <label className="field"><span>{L('結果', '결과')}</span><select value={score.outcome} onChange={(e) => setScore({ ...score, outcome: e.target.value })}><option value="independent">{L('自力で成功', '독립 성공')}</option><option value="assisted">{L('ヒントで成功', '도움 성공')}</option><option value="failed">{L('失敗', '실패')}</option></select></label>
            {[['safety', L('安全（遮断・記録の一致）', '안전(차단·기록 일치)')], ['understanding', L('利用者の理解', '사용자 이해')], ['note', L('詰まった点・発言', '막힌 지점·발언')]].map(([k, t]) => <label className="field" key={k}><span>{t}</span><input value={score[k]} onChange={(e) => setScore({ ...score, [k]: e.target.value })} /></label>)}
            <button className="btn sm" disabled={!s.running} onClick={() => send({ op: 'finish', score })}>{L('課題終了', '과업 종료')}</button>
            <div className="controls"><input value={hint} onChange={(e) => setHint(e.target.value)} placeholder={L('ヒント内容', '힌트 내용')} /><button className="btn sm ghost" onClick={() => { send({ op: 'hint', text: hint }); setHint(''); }}>{L('ヒント記録', '힌트 기록')}</button></div>
          </section>
          <section className="card"><h3>{L('代理操作', '다른 역할 대행')}</h3><div className="chips">{proxy.map((t) => <button key={t} onClick={() => send({ op: 'proxy', type: t })}>{t}</button>)}</div>{message && <p className="error">{message}</p>}</section>
          <section className="card"><h3>{L('リンク・記録', '링크·기록')}</h3>
            <div className="chips"><button onClick={() => send({ op: 'reissue' })}>{L('再発行', '재발급')}</button><button onClick={() => send({ op: 'disable' })}>{L('無効化', '비활성화')}</button><button onClick={async () => { if (confirm(L('画面記録を削除しますか？', '화면 기록을 삭제할까요?'))) { await api(`/api/admin/sessions/${id}/recording`, { method: 'DELETE' }); cursor.current = 0; setEvents([]); load(); } }}>{L('画面記録を削除', '화면 기록 삭제')}</button></div>
            {link && <p className="link"><code>{link}</code></p>}
            <p>{[['events', 'events.csv'], ['taps', 'taps.csv'], ['metrics', 'metrics.json']].map(([k, n]) => <a key={k} className="btn sm ghost" href={`/api/admin/sessions/${id}/export?kind=${k}`}>{n}</a>)}</p></section>
          <section className="card timeline"><h3>{L('タイムライン', '타임라인')}</h3>{[...data.events].reverse().map((e) => <p key={e.id}><time>{new Date(e.at).toLocaleTimeString()}</time> <b>{e.actor}</b> {e.task} {e.type}</p>)}</section>
        </aside>
      </div>
    </main>
  );
}
