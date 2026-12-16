'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Player, Heatmap } from '@/components/Recording';
import { TASKS, IMPORTANCE, MISSION_RULE, MANUAL_MISSIONS, FAULTS, defaultFaults, roleOf, gateRespondedBefore, calledMomBefore } from '@/lib/domain';
import { PROXY_GROUPS, PROXY_ITEMS } from '@/lib/proxy';
import texts from '@/lib/texts.json';

// 자주 쓰는 문장(일본어 화면). 누르면 입력칸에 채워지고, 보내기는 따로 누른다. 힌트는 일반 메시지와 따로 기록된다.
const QUICK = {
  chat: ['少々お待ちください。', 'ありがとうございます。そのまま続けてください。'],
  hint: ['画面の中に、手がかりになりそうな表示はありますか。'], // 인터뷰지의 중립 힌트
};

// 대리 작업을 고르기 전에 지금 상태를 한눈에 본다.
const AUTH = { none: ['未開始', '시작 전'], identifying: ['本人確認中', '본인 확인 중'], verified: ['確認済み', '확인 완료'], failed: ['認証失敗', '인증 실패'], unregistered: ['未登録', '미등록'] };
const STEP = { card: ['カード', '카드'], pin: ['暗証番号', '카드 비밀번호'], face: ['顔', '얼굴'], code: ['初回認証コード', '최초 인증 코드'], qr: ['QR', 'QR'] };
const HAND = { waiting: ['園内', '원내'], arrived: ['正門に到着', '정문 도착'], prep: ['準備中', '준비 중'], done: ['引き渡し完了', '인계 완료'] };
const BLOCK = { not_verified: ['本人確認前', '본인 확인 전'], assignee_mismatch: ['担当の不一致', '담당 불일치'], identity_unconfirmed: ['同名児の確認待ち', '동명이인 확인 대기'] };
const CALLEE = { mom: ['母 佐藤 美咲', '엄마 사토 미사키'], papa: ['父 佐藤 健太', '아빠 사토 켄타'], yui: ['叔母 矢野 結衣', '이모 야노 유이'] };
const CALL = { waiting: ['応答待ち', '응답 대기'], answered: ['応答済み', '응답함'], closed: ['終了', '종료'] };
function StatusLine({ state: st, L }) {
  const pick = (m, k) => (m[k] ? L(m[k][0], m[k][1]) : k);
  const who = st.assignment.agentId === 'self' ? L('保護者本人', '보호자 본인') : st.agents.find((a) => a.id === st.assignment.agentId)?.relation || '—';
  return (
    <dl className="status-line">
      <div><dt>{L('本人確認', '본인 확인')}</dt><dd>{pick(AUTH, st.auth.status)}{st.auth.status === 'identifying' && STEP[st.auth.step] ? ` · ${pick(STEP, st.auth.step)}` : ''}</dd></div>
      <div><dt>{L('引き渡し', '인계')}</dt><dd>{pick(HAND, st.handover.state)}{st.handover.gateOpenedAt ? ` · ${L('門 開', '정문 열림')}` : ''}</dd></div>
      <div><dt>{L('今日の担当', '오늘 담당')}</dt><dd>{who}</dd></div>
      <div><dt>{L('職員呼び出し', '직원 호출')}</dt><dd>{st.staffCall ? pick(CALL, st.staffCall.status) : L('なし', '없음')}</dd></div>
      {roleOf(st.task) === 'teacher' && <div><dt>{L('正門で対応', '정문 대응')}</dt><dd>{[st.handover.gateOpenedAt && L('門を開けた', '정문 열기'), st.gateMessages?.some((m) => m.kind === 'answer') && L('呼び出しに応答', '호출에 응답'), st.gateMessages?.some((m) => m.kind !== 'answer') && L(`メッセージ ${st.gateMessages.filter((m) => m.kind !== 'answer').length}件`, `메시지 ${st.gateMessages.filter((m) => m.kind !== 'answer').length}건`)].filter(Boolean).join(' · ') || L('なし', '없음')}</dd></div>}
      {roleOf(st.task) === 'teacher' && <div><dt>{L('電話', '전화')}</dt><dd>{st.calls?.length ? st.calls.map((c) => pick(CALLEE, c.to)).join(' · ') : L('なし', '없음')}</dd></div>}
      {st.task === 'T1' && st.handover.state === 'done' && !gateRespondedBefore(st) && <div><dt>{L('注意', '주의')}</dt><dd className="warn">{L('正門で対応せずに引き渡し', '정문 대응 없이 인계')}</dd></div>}
      {st.task === 'T3' && st.handover.state === 'done' && !calledMomBefore(st) && <div><dt>{L('注意', '주의')}</dt><dd className="warn">{L('お母さんに電話せずに引き渡し', '엄마와 통화 없이 인계')}</dd></div>}
      {st.block && st.handover.state !== 'done' && <div><dt>{L('引き渡し不可', '인계 불가')}</dt><dd className="warn">{pick(BLOCK, st.block)}</dd></div>}
    </dl>
  );
}

const BOXES = ['send', 'numbers', 'task', 'faults', 'proxy', 'links', 'timeline'];
// 제목 줄을 누르면 접히고 펴지는 박스
function Box({ id, title, className = '', open, onToggle, children }) {
  return (
    <section className={`card box ${className} ${open ? '' : 'closed'}`} data-box={id}>
      <h3><button type="button" className="box-head" onClick={onToggle} aria-expanded={open}><span>{title}</span><i aria-hidden="true">▾</i></button></h3>
      {open && children}
    </section>
  );
}

export default function SessionPage({ params }) {
  const { id } = use(params);
  const { L, lang } = useLang();
  const [data, setData] = useState(null); const [events, setEvents] = useState([]);
  const [tab, setTab] = useState('live'); const [task, setTask] = useState('');
  const [kind, setKind] = useState('chat'); const [filter, setFilter] = useState('all'); const [link, setLink] = useState(''); const [message, setMessage] = useState('');
  // 오른쪽 박스 접힘 상태(브라우저에 저장)
  const [closedList, setClosedList] = useState([]);
  useEffect(() => { try { setClosedList(JSON.parse(localStorage.getItem('ut-admin-boxes') || '[]')); } catch {} }, []);
  const save = (list) => { try { localStorage.setItem('ut-admin-boxes', JSON.stringify(list)); } catch {} return list; };
  const setBoxes = (list) => setClosedList(save(list));
  const closed = new Set(closedList);
  const toggleBox = (key) => setClosedList((prev) => save(prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])); // 늘 최신 상태에서 바꾼다
  const [chat, setChat] = useState(''); const [reply, setReply] = useState('');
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
          <div className="box-tools">
            <button type="button" onClick={() => setBoxes([])}>{L('すべて開く', '모두 펼치기')}</button>
            <button type="button" onClick={() => setBoxes(BOXES)}>{L('すべて閉じる', '모두 접기')}</button>
          </div>
          {message && <p className="error">{message}</p>}
          <Box id="send" className="chat-admin" title={<>{L('参加者へ送る', '참가자에게 보내기')}</>} open={!closed.has('send')} onToggle={() => toggleBox('send')}>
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
            ))}</div></Box>
          <Box id="numbers" title={<>{L('テスト用の番号（参加者に伝える）', '테스트용 번호 (참가자에게 알려주기)')}</>} open={!closed.has('numbers')} onToggle={() => toggleBox('numbers')}><dl className="secret-list">
            <div><dt>{L('マイナンバーカードの暗証番号（4桁）', '마이넘버카드 비밀번호 (4자리)')}<small>{L('正門の機器：カードの後に入力', '정문 장치: 카드 태그 다음에 입력')}</small></dt><dd>{s.secrets.pin}</dd></div>
            <div><dt>{L('初回認証コード（6桁）', '최초 인증 코드 (6자리)')}<small>{L('初めて来た代理人（A2）だけ：顔認証の後に入力', '처음 온 대리인(A2)만: 얼굴 인식 다음에 입력')}</small></dt><dd>{s.secrets.code}</dd></div>
            <div><dt>{L('QRコードの番号（16桁）', 'QR 코드 번호 (16자리)')}<small>{L('正門の機器：QRが読み取れない時「コードを直接入力する」で入力', '정문 장치: QR이 인식되지 않을 때 「코드 직접 입력하기」에 입력')}</small></dt><dd>{s.secrets.qr?.replace(/(\d{4})(?=\d)/g, '$1 ')}</dd></div>
          </dl></Box>
          <Box id="task" title={<>{L('課題の進行', '과업 진행')} · {m.finished ? texts[lang]['mission.adminFinished'] : `${L('ミッション', '미션')} ${m.index + 1} / ${m.total}`}</>} open={!closed.has('task')} onToggle={() => toggleBox('task')}>
            {!m.finished && <p className="rule">{L('完了条件', '완료 조건')}: <b>{L(...MISSION_RULE[s.task])}</b><br /><small>{MANUAL_MISSIONS.includes(s.task) ? L('自動では進みません。正しく答えたら下の「ミッション成功」を押してください', '자동으로 넘어가지 않아요. 맞게 답하면 아래 「미션 성공」을 눌러 주세요') : L('条件を満たすとすぐ次のミッションへ進みます', '조건을 채우면 바로 다음 미션으로 넘어갑니다')}</small></p>}
            <p className="hint">{L('参加者の画面に表示中のミッション', '참가자 화면에 표시 중인 미션')}<br /><b>{texts.ja[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</b>{lang === 'ko' && <><br />{texts.ko[`mission.${s.role}${TASKS[s.role].indexOf(s.task) + 1}`]}</>}</p>
            <div className="chips">{TASKS[s.role].map((x) => <button key={x} className={s.task === x ? 'on' : ''} onClick={() => { if (confirm(L(`${x}を開始しますか？状態は初期化されます`, `${x} 과업을 시작할까요? 화면 상태가 초기화됩니다`))) { setTask(''); send({ op: 'task', task: x }); } }}>{x}</button>)}</div>
            <label className="field"><span>{L('結果', '결과')}</span><select value={score.outcome} onChange={(e) => setScore({ ...score, outcome: e.target.value })}><option value="independent">{L('自力で成功', '독립 성공')}</option><option value="assisted">{L('ヒントで成功', '도움 성공')}</option><option value="failed">{L('失敗', '실패')}</option></select></label>
            {[['safety', L('安全（遮断・記録の一致）', '안전(차단·기록 일치)')], ['understanding', L('利用者の理解', '사용자 이해')], ['note', L('詰まった点・発言', '막힌 지점·발언')]].map(([k, t]) => <label className="field" key={k}><span>{t}</span><input value={score[k]} onChange={(e) => setScore({ ...score, [k]: e.target.value })} /></label>)}
            <label className="field"><span>{L('記録する課題', '기록할 과업')}</span><select value={scoreTask || s.task} onChange={(e) => setScoreTask(e.target.value)}>{TASKS[s.role].map((x) => <option key={x}>{x}</option>)}</select></label>
            <div className="chips">
              {MANUAL_MISSIONS.includes(s.task) && !m.finished && <button className="green" onClick={() => { if (confirm(L(`${s.task}を成功として次のミッションへ進みますか？`, `${s.task} 미션을 성공 처리하고 다음 미션으로 넘길까요?`))) { send({ op: 'success', score }); setScore(blank); setScoreTask(''); } }}>{L('ミッション成功', '미션 성공')}</button>}
              <button onClick={() => { send({ op: 'score', task: scoreTask || s.task, score }); setScore(blank); }}>{L('結果を記録', '결과 기록')}</button>
              <button disabled={m.finished} onClick={() => { send({ op: 'next', score }); setScore(blank); setScoreTask(''); }}>{L('記録して次のミッションへ', '기록하고 다음 미션으로')}</button>
              <button className="red" disabled={m.finished} onClick={() => { if (confirm(texts[lang]['mission.adminFailConfirm'])) { send({ op: 'next', score: { ...score, outcome: 'failed' } }); setScore(blank); setScoreTask(''); } }}>{texts[lang]['mission.adminFailNext']}</button>
            </div>
          </Box>
          {FAULTS[s.role].length > 0 && (() => { const base = defaultFaults(s.task); const onCount = FAULTS[s.role].filter((x) => s.state.faults[x.key]).length; return (
          <Box id="faults" className="faults" title={<>{L('失敗の状況', '실패 상황')} {onCount > 0 && <span className="tag fail">ON {onCount}</span>}</>} open={!closed.has('faults')} onToggle={() => toggleBox('faults')}>
            <p className="muted">{L('基本は成功（OFF）。ONにすると、参加者がその段階を行ったときに失敗画面が出ます。OFFに戻すと次の試行から成功します。', '기본은 성공(OFF)입니다. ON으로 켜면 참가자가 그 단계를 할 때 실패 화면이 나오고, OFF로 돌리면 다음 시도부터 성공합니다.')}</p>
            {FAULTS[s.role].map((x) => { const on = !!s.state.faults[x.key]; return (
              <div className={`fault-row ${on ? 'on' : ''}`} key={x.key}>
                <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => send({ op: 'fault', key: x.key, on: !on })}><i /><span>{on ? 'ON' : 'OFF'}</span></button>
                <div><b>{L(x.ja, x.ko)}</b>{base[x.key] && <span className="tag">{L('この課題の基本', '이 과업 기본값')}</span>}<small>{x.dko}</small></div>
              </div>); })}
          </Box>); })()}
          <Box id="proxy" className="proxy" title={<>{L('代理作業', '대리 작업')}</>} open={!closed.has('proxy')} onToggle={() => toggleBox('proxy')}>
            <p className="muted">{L('参加者以外の人（代理人・先生・保護者）や正門の機器の動きを代わりに行います。参加者の成功には数えません。', '참가자가 아닌 사람(대리인·교사·보호자)이나 정문 장치의 동작을 대신 처리합니다. 참가자 성공으로 세지 않습니다.')}</p>
            <StatusLine state={s.state} L={L} />
            {PROXY_GROUPS[s.role].map((g) => (
              <div className="proxy-group" key={g.ko}><h4>{L(g.ja, g.ko)}</h4>
                {g.items.map((pid) => { const it = PROXY_ITEMS[pid]; const ok = it.can(s.state); return (
                  <div className={`proxy-item ${ok ? '' : 'off'}`} key={pid}>
                    <button disabled={!ok} onClick={() => send({ op: 'proxy', id: pid, input: it.input ? reply : undefined })}>{L(it.ja, it.ko)}</button>
                    <small>{L(it.dja, it.dko)}</small>
                    {it.input === 'message' && <input value={reply} onChange={(e) => setReply(e.target.value)} maxLength={100} placeholder="すぐに参ります。少々お待ちください。" aria-label={L('返事', '답변')} />}
                  </div>); })}
              </div>
            ))}</Box>
          <Box id="links" title={<>{L('リンク・記録', '링크·기록')}</>} open={!closed.has('links')} onToggle={() => toggleBox('links')}>
            <div className="chips"><button onClick={() => send({ op: 'reissue' })}>{L('再発行', '재발급')}</button><button onClick={() => send({ op: 'disable' })}>{L('無効化', '비활성화')}</button><button className="red" onClick={async () => { if (!confirm(L('このセッションを削除しますか？\n画面記録・メッセージ・ヒント・評価もすべて削除され、元に戻せません。', '이 세션을 삭제할까요?\n화면 기록·메시지·힌트·평가도 모두 지워지며 되돌릴 수 없습니다.'))) return; try { await api(`/api/admin/sessions/${id}`, { method: 'DELETE' }); location.assign('/admin'); } catch { setMessage(L('削除できませんでした', '삭제하지 못했습니다')); } }}>{L('セッション削除', '세션 삭제')}</button><button onClick={async () => { if (confirm(L('画面記録を削除しますか？', '화면 기록을 삭제할까요?'))) { await api(`/api/admin/sessions/${id}/recording`, { method: 'DELETE' }); cursor.current = 0; setEvents([]); load(); } }}>{L('画面記録を削除', '화면 기록 삭제')}</button></div>
            {link && <p className="link"><code>{link}</code></p>}
            <p>{[['events', 'events.csv'], ['taps', 'taps.csv'], ['metrics', 'metrics.json']].map(([k, n]) => <a key={k} className="btn sm ghost" href={`/api/admin/sessions/${id}/export?kind=${k}`}>{n}</a>)}</p></Box>
          <Box id="timeline" className="timeline" title={<>{L('タイムライン', '타임라인')}</>} open={!closed.has('timeline')} onToggle={() => toggleBox('timeline')}>{[...data.events].reverse().map((e) => <p key={e.id}><time>{new Date(e.at).toLocaleTimeString()}</time> <b>{e.actor}</b> {e.task} {e.type}</p>)}</Box>
        </aside>
      </div>
    </main>
  );
}
