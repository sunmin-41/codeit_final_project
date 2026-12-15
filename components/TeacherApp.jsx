'use client';
import { useState } from 'react';
import { useLang } from './Lang';

const ROWS = [['16:20', '伊藤 悠真', '祖母', '12分遅れ', 'late'], ['16:30', '鈴木 花', '父', '準備中', 'go'], ['17:00', '田中 空', '父', '園内', ''], ['17:30', '木村 玲', 'シッター', '園内', ''], ['18:00', '山田 美緒', '母', '園内', '']];

export default function TeacherApp({ state, act }) {
  const { L } = useLang();
  const [tab, setTab] = useState('home');
  const [modal, setModal] = useState(null);
  const child = state.children.find((c) => c.id === state.childId);
  const agent = state.agents.find((a) => a.id === state.auth.agentId);
  const assigned = state.agents.find((a) => a.id === state.assignment.agentId);
  const h = state.handover; const call = state.staffCall;
  const why = state.block;
  const whyText = {
    not_verified: L('本人確認が完了していないため、引き渡しできません', '본인 확인이 끝나지 않아 인계할 수 없어요'),
    assignee_mismatch: L('今日のお迎え担当と来た人が違います', '오늘 담당과 온 사람이 달라요'),
    identity_unconfirmed: L('同じ名前のお子さんがいます。生年月日を確認してください', '같은 이름의 아이가 있어요. 생년월일을 확인해 주세요'),
  }[why];
  const status = h.state === 'done' ? L('降園', '하원 완료') : h.state === 'prep' ? L('準備中', '준비 중') : h.state === 'arrived' ? L('正門に到着', '정문 도착') : L('園内', '원내');
  const actions = (
    <div className="t-actions">
      {why && <p className="warn">{whyText}</p>}
      {why === 'identity_unconfirmed' && <button className="btn" onClick={() => setModal('identity')}>{L('お子さんを確認', '아이 확인')}</button>}
      <button className="btn ghost" disabled={!!why} onClick={() => act('open_gate')}>{h.gateOpenedAt ? L('正門を開けました', '정문을 열었어요') : L('正門を開ける', '정문 열기')}</button>
      {h.state !== 'prep' && h.state !== 'done' && <button className="btn" disabled={!!why || h.state !== 'arrived'} onClick={() => act('start_prep')}>{L('降園準備を始める', '하원 준비 시작')}</button>}
      {h.state === 'prep' && <button className="btn" disabled={!!why} onClick={() => setModal('handover')}>{L('引き渡し完了', '인계 완료')}</button>}
      {h.state === 'done' && <p className="ok">{L('引き渡し完了', '인계 완료')} {new Date(h.doneAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}</p>}
    </div>
  );
  const callBox = call && call.status !== 'closed' && (
    <section className="card t-call"><h3>{L('職員呼び出し', '직원 호출')} · {call.status === 'waiting' ? L('未応答', '응답 대기') : L('応答中', '응답 중')}</h3>
      <div className="chips">{[L('少々お待ちください', '잠시만 기다려 주세요'), L('今から確認に行きます', '지금 확인하러 갈게요')].map((m) => <button key={m} onClick={() => act('staff_answer', { message: m })}>{m}</button>)}<button className="red" onClick={() => act('staff_end')}>{L('呼び出し終了', '호출 종료')}</button></div>
    </section>
  );
  return (
    <div className="t" data-screen={modal ? `t-modal-${modal}` : `t-${tab}`}>
      <header>
        <img src="/assets/rabbit.png" alt="" /><span><b>{L('うさぎ組', '토끼반')}</b><small>伊藤 直子 {L('先生', '선생님')}</small></span>
        <nav>{[['home', 'ホーム', '홈'], ['gate', '正門', '정문'], ['attendance', '登降園', '등하원'], ['children', '子供情報', '아이 정보']].map(([v, ja, ko]) => <button key={v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>{L(ja, ko)}</button>)}</nav>
        <span className="cam">● {L('正門カメラ接続中', '정문 카메라 연결됨')}</span><span className="clock">{L('午後', '오후 ')}4:32</span>
      </header>
      {tab === 'home' && (
        <main className="t-home">
          <div className="t-head"><div><small>{L('12月4日 金曜日', '12월 4일 금요일')}</small><h1>{L('うさぎ組の今日', '토끼반의 오늘')}</h1></div>
            <p className="t-stats">{L('登園', '등원')} <b>7/8</b>　{L('降園', '하원')} <b>{h.state === 'done' ? 2 : 1}</b>　{L('今日の代理人', '오늘 대리인')} <b>3</b></p></div>
          <div className="t-left">
            <button className="t-camera" onClick={() => setTab('gate')}><img src={agent?.photo || '/assets/agent-aunt.jpg'} alt="" style={{ visibility: h.state === 'waiting' ? 'hidden' : 'visible' }} /><span>LIVE · CAM 01</span><b>{agent && h.state !== 'done' ? L(`${agent.relation}（代理人）が正門にいます`, `${agent.relation}(대리인)이 정문에 있어요`) : L('正門の前に人はいません', '정문 앞에 사람이 없어요')}</b></button>
            <section className="card"><h3>{L('今やること', '지금 할 일')}</h3>
              {call && call.status !== 'closed' && <div className="todo"><span>{L('正門から職員呼び出し', '정문에서 직원 호출')}</span><button className="btn sm" onClick={() => setTab('gate')}>{L('対応する', '대응하기')}</button></div>}
              {h.state !== 'done' && h.state !== 'waiting' && <div className="todo"><span><b>{child.name} · {status}</b><small>{agent?.relation}</small></span><button className="btn sm" onClick={() => setTab('gate')}>{L('確認する', '확인하기')}</button></div>}
              <p className="hint">17:30 木村 玲 · {L('初めての代理人。正門で顔を確認してください', '처음 오는 대리인. 정문에서 얼굴을 확인해 주세요')}</p></section>
          </div>
          <section className="card t-list"><h3>{L('今日の降園順', '오늘의 하원 순서')}</h3>
            <table><thead><tr>{[L('時間', '시간'), L('子ども', '아이'), L('お迎えの人', '데리러 오는 사람'), L('状態', '상태')].map((x) => <th key={x}>{x}</th>)}</tr></thead>
              <tbody>
                {[['16:30', child.name, state.assignment.agentId === 'self' ? '母' : assigned?.relation, status, 'go', true], ...ROWS].sort((a, b) => a[0].localeCompare(b[0]))
                  .map((r) => <tr key={r[1]} onClick={r[5] ? () => setTab('gate') : undefined}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td className={r[4]}>{r[3]}</td></tr>)}
              </tbody></table></section>
        </main>
      )}
      {tab === 'gate' && (
        <main className="t-gate">
          <div>
            <h1>{agent && h.state !== 'waiting' ? L(`${child.name}のお迎えに${agent.relation}が来ました`, `${child.name}을(를) 데리러 ${agent.relation}이 왔어요`) : L('正門', '정문')}</h1>
            {agent ? <div className="t-faces"><figure><img src={agent.photo} alt="" /><figcaption>{L('保護者が登録した写真', '보호자가 등록한 사진')}</figcaption></figure><figure><img src={agent.photo} alt="" /><figcaption>{L('今の正門 · 顔一致 98%', '지금 정문 · 얼굴 일치 98%')}</figcaption></figure></div>
              : <p className="empty">{state.auth.status === 'failed' ? L('顔認証に失敗した訪問者がいます', '얼굴 인증에 실패한 방문자가 있어요') : L('正門の前に人はいません', '정문 앞에 사람이 없어요')}</p>}
            {agent && <p className="who"><b>{agent.name}</b> {agent.relation} · {L('代理人', '대리인')}</p>}
          </div>
          <aside>
            {callBox}
            <section className="card"><small>{L('引き渡す子ども', '인계할 아이')}</small><h3>{child.name}</h3><p>{child.className} · {child.age}{L('歳', '세')}</p><p className="hint">{L('水泳バッグも一緒に渡してください', '수영 가방도 함께 전달해 주세요')}</p></section>
            {actions}
          </aside>
        </main>
      )}
      {tab === 'attendance' && (
        <main className="t-page"><h1>{L('今日の登降園', '오늘의 등하원')}</h1><section className="card"><table><tbody>
          <tr><td>16:30</td><td>{child.name}</td><td>{status}</td></tr>{ROWS.map((r) => <tr key={r[1]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[3]}</td></tr>)}</tbody></table></section>
          <h3>{L('過去の記録', '지난 기록')}</h3><section className="card"><table><tbody>{state.history.map((r) => <tr key={r.date}><td>{r.date}</td><td>{r.pickup}</td><td>{r.by}</td></tr>)}</tbody></table></section></main>
      )}
      {tab === 'children' && (
        <main className="t-page"><h1>{L('子供情報', '아이 정보')}</h1>{state.children.map((c) => <section className="card" key={c.id}><h3>{c.name} <small>{c.kana}</small></h3><p>{c.className} · {c.age}{L('歳', '세')} · {L('生年月日', '생년월일')} {c.birthDate}</p></section>)}</main>
      )}
      {modal && (
        <div className="dim"><div className="modal" role="dialog">
          {modal === 'identity' ? (<><h2>{L('どちらのお子さんですか？', '어느 아이인가요?')}</h2><p>{L(`お迎え対象: ${state.children[0].className}`, `데려갈 아이: ${state.children[0].className}`)}</p>
            {state.children.map((c) => <button key={c.id} className="option" onClick={async () => { if (await act('confirm_identity', { childId: c.id, birthDate: c.birthDate })) setModal(null); }}><b>{c.name}</b> {c.className} · {c.birthDate}</button>)}</>)
            : (<><h2>{L(`${child.name}を${agent?.relation}に引き渡しますか？`, `${child.name}을(를) ${agent?.relation}에게 인계할까요?`)}</h2><p>{L('押すと保護者アプリに引き渡し時刻が残ります', '누르면 보호자 앱에 인계 시각이 남아요')}</p>
              <button className="btn" onClick={async () => { if (await act('handover')) setModal(null); }}>{L('引き渡し完了', '인계 완료')}</button></>)}
          <button className="btn ghost" onClick={() => setModal(null)}>{L('キャンセル', '취소')}</button>
        </div></div>
      )}
    </div>
  );
}
