'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Player, Heatmap } from '@/components/Recording';
import { TASKS, IMPORTANCE } from '@/lib/domain';
import texts from '@/lib/texts.json';

// 자주 쓰는 문장(일본어 화면). 누르면 입력칸에 채워지고, 보내기는 따로 누른다. 힌트는 일반 메시지와 따로 기록된다.
const QUICK = {
  chat: ['少々お待ちください。', 'ありがとうございます。そのまま続けてください。'],
  hint: ['画面の中に、手がかりになりそうな表示はありますか。'], // 인터뷰지의 중립 힌트
};

export default function SessionPage({ params }) {
  const { id } = use(params);
  const { L, lang } = useLang();
  const [data, setData] = useState(null); const [events, setEvents] = useState([]);
  const [tab, setTab] = useState('live'); const [task, setTask] = useState('');
  const [kind, setKind] = useState('chat'); const [filter, setFilter] = useState('all'); const [link, setLink] = useState(''); const [message, setMessage] = useState('');
  const [chat, setChat] = useState('');
  const blank = { outcome: 'independent', safety: '', understanding: '', note: '' };
  const [score, setScore] = useState(blank); const [scoreTask, setScoreTask] = useState('');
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
      } catch (e) { if (e.code === 'db_unset') setMessage('Turso 데이터베이스가 연결되지 않았습니다'); }
    } while (again.current);
    busy.current = false;
  }, [id, pull]);
  useEffect(() => {
    load();
    const poll = setInterval(load, 800); // 실시간 보기: 1초 안팎으로 갱신
    return () => clearInterval(poll);
  }, [id, load]);
  if (!data) return <main className="admin">…</main>;
  const s = data.session;
  const viewTask = task || s.task;
  const m = s.state.mission;
  // 보낸 메시지·힌트(최근 것이 위). 힌트는 과업·화면과 함께 보인다.
  const sent = data.events.filter((e) => e.type === 'chat' || e.type === 'task_hint').map((e) => ({ ...e, kind: e.type === 'chat' ? 'chat' : 'hint' })).reverse();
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
          <section className="card chat-admin"><h3>{L('参加者へ送る', '참가자에게 보내기')}</h3>
            <div className="chips">{[['chat', L('メッセージ', '메시지')], ['hint', `💡 ${L('ヒント', '힌트')}`]].map(([k, n]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{n}</button>)}</div>
            <p className="muted">{kind === 'hint'
              ? L(`ヒントとして送り、別に記録します（課題 ${s.task} · 画面 ${s.screen || '不明'}）`, `힌트로 보내고 따로 기록합니다 (과업 ${s.task} · 화면 ${s.screen || '알 수 없음'})`)
              : L('参加者の画面の左側に表示されます（画面は隠しません）', '참가자 화면 왼쪽에 표시됩니다 (화면을 가리지 않음)')}</p>
            <div className="chips">{QUICK[kind].map((q) => <button key={q} onClick={() => setChat(q)}>{q}</button>)}</div>
            <form className="controls" onSubmit={(e) => { e.preventDefault(); if (!chat.trim()) return; send({ op: kind, text: chat }); setChat(''); }}>
              <input value={chat} onChange={(e) => setChat(e.target.value)} maxLength={300} placeholder={kind === 'hint' ? L('ヒント（Enterで送信）', '힌트 (Enter로 보내기)') : L('メッセージ（Enterで送信）', '메시지 (Enter로 보내기)')} />
              <button className="btn sm" disabled={!chat.trim()}>{L('送信', '보내기')}</button>
            </form>
            <div className="chips sent-filter">{[['all', L('すべて', '전체')], ['chat', L('メッセージ', '메시지')], ['hint', L('ヒント', '힌트')]].map(([k, n]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{n} {sent.filter((e) => k === 'all' || e.kind === k).length}</button>)}</div>
            <div className="chat-sent">{sent.filter((e) => filter === 'all' || e.kind === filter).map((e) => (
              <p key={e.id} className={e.kind}><time>{new Date(e.at).toLocaleTimeString()}</time>{e.kind === 'hint' && <b>💡 {e.task}{e.detail.screen ? ` · ${e.detail.screen}` : ''}{e.detail.sent ? '' : ` · ${L('記録のみ', '기록만')}`}</b>} {e.detail.text}</p>
            ))}</div></section>
          <section className="card"><h3>{L('テスト用の番号（参加者に伝える）', '테스트용 번호 (참가자에게 알려주기)')}</h3><p>PIN <b>{s.secrets.pin}</b> · CODE <b>{s.secrets.code}</b></p></section>
          <section className="card"><h3>{L('課題の進行', '과업 진행')} · {m.finished ? texts[lang]['mission.adminFinished'] : `${L('ミッション', '미션')} ${m.index + 1} / ${m.total}`}</h3>
            <p className="muted">{m.finished ? '' : m.complete ? L('完了を確認。参加者画面で次へ進みます', '완료 확인됨. 참가자 화면이 다음으로 넘어갑니다') : m.selfReport ? L('参加者が「確認できました」を押すと次へ', '참가자가 \'확인했어요\'를 누르면 다음으로') : s.task === 'P3' ? L('代理操作で引き渡しを完了すると、参加者に「確認できました」が表示されます', '대행으로 인계를 완료하면 참가자에게 \'확인했어요\' 버튼이 나타납니다') : s.task === 'A4' ? L('未登録画面で職員を呼ぶか「確認できました」で次へ', '미등록 화면에서 직원 호출 또는 \'확인했어요\'로 다음으로') : L('完了すると参加者画面で自動的に次へ', '완료하면 참가자 화면이 자동으로 다음으로')}</p>
            <p className="hint">{L('参加者の画面に表示中のミッション', '참가자 화면에 표시 중인 미션')}<br /><b>{texts.ja[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</b>{lang === 'ko' && <><br />{texts.ko[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</>}</p>
            <div className="chips">{TASKS[s.role].map((x) => <button key={x} className={s.task === x ? 'on' : ''} onClick={() => { if (confirm(L(`${x}を開始しますか？状態は初期化されます`, `${x} 과업을 시작할까요? 화면 상태가 초기화됩니다`))) { setTask(''); send({ op: 'task', task: x }); } }}>{x}</button>)}</div>
            <label className="field"><span>{L('結果', '결과')}</span><select value={score.outcome} onChange={(e) => setScore({ ...score, outcome: e.target.value })}><option value="independent">{L('自力で成功', '독립 성공')}</option><option value="assisted">{L('ヒントで成功', '도움 성공')}</option><option value="failed">{L('失敗', '실패')}</option></select></label>
            {[['safety', L('安全（遮断・記録の一致）', '안전(차단·기록 일치)')], ['understanding', L('利用者の理解', '사용자 이해')], ['note', L('詰まった点・発言', '막힌 지점·발언')]].map(([k, t]) => <label className="field" key={k}><span>{t}</span><input value={score[k]} onChange={(e) => setScore({ ...score, [k]: e.target.value })} /></label>)}
            <label className="field"><span>{L('記録する課題', '기록할 과업')}</span><select value={scoreTask || s.task} onChange={(e) => setScoreTask(e.target.value)}>{TASKS[s.role].map((x) => <option key={x}>{x}</option>)}</select></label>
            <div className="chips">
              <button onClick={() => { send({ op: 'score', task: scoreTask || s.task, score }); setScore(blank); }}>{L('結果を記録', '결과 기록')}</button>
              <button disabled={m.finished} onClick={() => { send({ op: 'next', score }); setScore(blank); setScoreTask(''); }}>{L('記録して次のミッションへ', '기록하고 다음 미션으로')}</button>
              <button className="red" disabled={m.finished} onClick={() => { if (confirm(texts[lang]['mission.adminFailConfirm'])) { send({ op: 'next', score: { ...score, outcome: 'failed' } }); setScore(blank); setScoreTask(''); } }}>{texts[lang]['mission.adminFailNext']}</button>
            </div>
          </section>
          <section className="card"><h3>{L('代理操作', '다른 역할 대행')}</h3><div className="chips">{proxy.map((t) => <button key={t} onClick={() => send({ op: 'proxy', type: t })}>{t}</button>)}</div>{message && <p className="error">{message}</p>}</section>
          <section className="card"><h3>{L('リンク・記録', '링크·기록')}</h3>
            <div className="chips"><button onClick={() => send({ op: 'reissue' })}>{L('再発行', '재발급')}</button><button onClick={() => send({ op: 'disable' })}>{L('無効化', '비활성화')}</button><button className="red" onClick={async () => { if (!confirm(L('このセッションを削除しますか？\n画面記録・メッセージ・ヒント・評価もすべて削除され、元に戻せません。', '이 세션을 삭제할까요?\n화면 기록·메시지·힌트·평가도 모두 지워지며 되돌릴 수 없습니다.'))) return; try { await api(`/api/admin/sessions/${id}`, { method: 'DELETE' }); location.assign('/admin'); } catch { setMessage(L('削除できませんでした', '삭제하지 못했습니다')); } }}>{L('セッション削除', '세션 삭제')}</button><button onClick={async () => { if (confirm(L('画面記録を削除しますか？', '화면 기록을 삭제할까요?'))) { await api(`/api/admin/sessions/${id}/recording`, { method: 'DELETE' }); cursor.current = 0; setEvents([]); load(); } }}>{L('画面記録を削除', '화면 기록 삭제')}</button></div>
            {link && <p className="link"><code>{link}</code></p>}
            <p>{[['events', 'events.csv'], ['taps', 'taps.csv'], ['metrics', 'metrics.json']].map(([k, n]) => <a key={k} className="btn sm ghost" href={`/api/admin/sessions/${id}/export?kind=${k}`}>{n}</a>)}</p></section>
          <section className="card timeline"><h3>{L('タイムライン', '타임라인')}</h3>{[...data.events].reverse().map((e) => <p key={e.id}><time>{new Date(e.at).toLocaleTimeString()}</time> <b>{e.actor}</b> {e.task} {e.type}</p>)}</section>
        </aside>
      </div>
    </main>
  );
}
