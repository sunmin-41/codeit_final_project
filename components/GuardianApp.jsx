'use client';
import { useState } from 'react';
import { validateAgent } from '@/lib/domain';
import { useLang } from './Lang';

const WEEK = [['29', '30', '1', '2', '3', '4', '5']];
const FIELDS = [
  ['name', '氏名', '이름', '例) 中村 莉子'], ['kana', 'ふりがな', '후리가나', '例) なかむら りこ'], ['relation', '続柄', '관계', '例) 叔母'],
  ['phone', '連絡先', '연락처', '例) 090-1234-5678'], ['birthDate', '生年月日', '생년월일', ''], ['occupation', '職業', '직업', '例) 会社員'],
];
const EMPTY = { name: '', kana: '', relation: '', phone: '', birthDate: '', occupation: '' };

export default function GuardianApp({ state, act }) {
  const { L, lang } = useLang();
  const [tab, setTab] = useState('home');
  const [seg, setSeg] = useState('pickup');
  const [sheet, setSheet] = useState(false);
  const [pick, setPick] = useState(null);
  const [view, setView] = useState({ name: 'list' });
  const child = state.children[0];
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const escort = state.assignment.agentId === 'self' ? L('自分', '본인') : agent ? `${agent.relation}(${agent.name})` : '—';
  const h = state.handover;
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const go = (t) => { setTab(t); setView({ name: 'list' }); setSheet(false); };
  const errorText = (code) => ({
    required: L('入力してください', '입력해 주세요'), kana: L('ひらがな、またはカタカナで入力してください', '히라가나 또는 가타카나로 입력해 주세요'),
    phone: L('正しい電話番号を入力してください', '올바른 전화번호를 입력해 주세요'), date: L('正しい日付を入力してください', '올바른 날짜를 입력해 주세요'),
    underage: L('18歳未満の方は登録できません', '18세 미만은 등록할 수 없어요'), too_long: L('長すぎます', '너무 길어요'),
  }[code]);

  const screen = sheet ? 'g-change-sheet' : tab === 'agents' ? `g-agents-${view.name}${view.name === 'form' ? `-${view.step}` : ''}` : tab === 'schedule' ? `g-schedule-${seg}` : `g-${tab}`;

  const agentsBody = () => {
    if (view.name === 'form') {
      const d = view.data;
      const set = (patch) => setView((v) => ({ ...v, ...patch }));
      const errors = view.errors || {};
      if (view.step === 'input') {
        return (
          <form noValidate onSubmit={(e) => { e.preventDefault(); const er = validateAgent(d); set(Object.keys(er).length ? { errors: er } : { errors: {}, step: view.id ? 'confirm' : 'photo' }); }}>
            <h1>{view.id ? L('情報を編集', '정보 수정') : L('新しい代理人を登録しますね', '새 대리인을 등록할게요')}</h1>
            {FIELDS.map(([k, ja, ko, ph]) => (
              <label className="field" key={k} data-mask={k === 'phone' ? '' : undefined}>
                <span>{L(ja, ko)}</span>
                <input type={k === 'birthDate' ? 'date' : 'text'} value={d[k]} placeholder={ph} aria-label={L(ja, ko)} onChange={(e) => set({ data: { ...d, [k]: e.target.value } })} />
                {errors[k] && <em>{errorText(errors[k])}</em>}
              </label>
            ))}
            <button className="cta">{L('次へ', '다음')}</button>
          </form>
        );
      }
      if (view.step === 'photo') {
        return (
          <>
            <h1>{L('代理人の顔写真を登録しますね', '대리인의 얼굴 사진을 등록할게요')}</h1>
            <p className="sub">{L('明るい場所で正面を向いて撮ります（テストでは写真は使いません）', '밝은 곳에서 정면을 보고 찍어요 (테스트에서는 실제 사진을 쓰지 않아요)')}</p>
            <img className="photo" src="/assets/agent-aunt.jpg" alt="" />
            {view.photoError && <p className="error">{L('顔がよく見えません', '얼굴이 잘 보이지 않아요')}</p>}
            <button className="cta" onClick={() => set(state.faults?.photo ? { photoError: true } : { step: 'confirm', photoError: false })}>{L('この写真で登録する', '이 사진으로 등록')}</button>
            <button className="cta ghost" onClick={() => set({ photoError: true })}>{L('別の写真を選ぶ', '다른 사진 선택')}</button>
          </>
        );
      }
      return (
        <>
          <h1>{L('この内容で登録しますか？', '이 내용으로 등록할까요?')}</h1>
          <dl className="rows" data-mask-text-group="">{FIELDS.map(([k, ja, ko]) => <div key={k}><dt>{L(ja, ko)}</dt><dd {...(k === 'phone' ? { 'data-mask-text': '' } : {})}>{d[k]}</dd></div>)}</dl>
          <button className="cta" onClick={async () => {
            const ok = await act(view.id ? 'update_agent' : 'register_agent', view.id ? { ...d, id: view.id } : { ...d, photo: 'ok' });
            if (ok) setView({ name: view.id ? 'list' : 'done' });
          }}>{view.id ? L('変更する', '변경하기') : L('登録する', '등록하기')}</button>
          <button className="cta ghost" onClick={() => set({ step: 'input' })}>{L('修正する', '수정하기')}</button>
        </>
      );
    }
    if (view.name === 'done') {
      return (<div className="center"><div className="check">✓</div><h1>{L('代理人の登録が完了しました', '대리인 등록이 완료됐어요')}</h1><p className="sub">{L('代理人にQRコードを送りました', '대리인에게 QR 코드를 보냈어요')}</p><button className="cta" onClick={() => setView({ name: 'list' })}>{L('確認しました', '확인했어요')}</button></div>);
    }
    if (view.name === 'detail') {
      const a = state.agents.find((x) => x.id === view.id);
      return (
        <>
          <button className="back" aria-label="back" onClick={() => setView({ name: 'list' })}>‹</button>
          <img className="photo" src={a.photo} alt="" />
          <h1 className="center">{a.name}</h1><p className="badge">{L('本人確認済み', '본인 확인 완료')}</p>
          <dl className="rows">{FIELDS.map(([k, ja, ko]) => <div key={k}><dt>{L(ja, ko)}</dt><dd {...(k === 'phone' ? { 'data-mask-text': '' } : {})}>{a[k]}</dd></div>)}</dl>
          <button className="cta ghost" onClick={() => setView({ name: 'form', step: 'input', id: a.id, data: { ...a, phone: '' } })}>{L('情報を編集', '정보 수정')}</button>
        </>
      );
    }
    return (
      <>
        <h1>{L('代理人一覧', '대리인 목록')}</h1>
        {state.agents.map((a) => (
          <button className="person" key={a.id} onClick={() => setView({ name: 'detail', id: a.id })}>
            <img src={a.photo} alt="" /><span><b>{a.relation}</b><small>{a.name} ({a.kana})</small></span><i>›</i>
          </button>
        ))}
        <button className="cta ghost" onClick={() => setView({ name: 'form', step: 'input', data: { ...EMPTY } })}>＋ {L('代理人を追加', '대리인 추가')}</button>
      </>
    );
  };

  return (
    <div className="g" data-screen={screen}>
      <div className="g-scroll" data-scroll>
        {tab === 'home' && (
          <div className="g-home">
            <div className="g-top"><b>{child.name.split(' ')[1]} ⌄</b><span aria-hidden>🔔 👤</span></div>
            <div className="bubble-row"><img src="/assets/frog.png" alt="" /><p>{L('今日はお迎えの日です！', '오늘은 아이를 데리러 가는 날이에요!')}</p></div>
            <section className="card">
              <div className="house"><img src="/assets/house.png" alt="" /><div><small>{L('今日の降園', '오늘의 하원')}</small>
                <h2>{h.state === 'done' ? <><em>{time(h.doneAt)}</em> {L('に引き渡しました', '에 인계했어요')}</> : <><em>14:00</em> {L('にお迎え予定です', '하원 예정이에요')}</>}</h2></div></div>
              <ol className="line">
                <li className={h.verifiedAt ? 'on' : ''}><time>{time(h.verifiedAt)}</time>{L('正門で本人確認', '정문에서 본인 확인')}</li>
                <li className={h.prepAt ? 'on' : ''}><time>{time(h.prepAt)}</time>{L('降園準備を開始', '하원 준비 시작')}</li>
                <li className={h.doneAt ? 'on' : ''}><time>{time(h.doneAt)}</time>{L('先生から引き取り', '선생님에게서 인계')}{h.doneAt && ` · ${escort}`}</li>
              </ol>
              <div className="split"><button onClick={() => go('schedule')}>{L('降園時間を変更', '하원 시간 변경')}</button><button onClick={() => { go('schedule'); setSheet(true); }}>{L('代理人を指定', '대리인 지정')}</button></div>
            </section>
            <section className="card"><small>{L('園からのお知らせ', '원에서 알림')}</small><img className="notice-img" src="/assets/notice.png" alt="" /></section>
          </div>
        )}
        {tab === 'schedule' && (
          <>
            <div className="g-top"><b>{child.name.split(' ')[1]} ⌄</b><span className="toggle"><i className="on">{L('出席', '출석')}</i><i>{L('欠席', '결석')}</i></span></div>
            <p className="month">‹　2026{L('年', '년 ')}12{L('月', '월')}　›</p>
            <div className="week">{(lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('').map((d) => <span key={d}>{d}</span>)}{WEEK[0].map((d) => <b key={d} className={d === '4' ? 'today' : ''}>{d}</b>)}</div>
            <div className="segs">{[['arrival', '登園', '등원'], ['pickup', '降園', '하원']].map(([v, ja, ko]) => <button key={v} className={seg === v ? 'on' : ''} onClick={() => setSeg(v)}>{L(ja, ko)}</button>)}</div>
            <div className="sched">
              <small>{L('12月4日 の付き添い', '12월 4일 동행')}</small>
              <h2><em>{seg === 'pickup' ? '14:00' : '8:30'}</em> {seg === 'pickup' ? L('降園予定', '하원 예정') : L('登園予定', '등원 예정')}</h2>
              <button className="row" onClick={() => setSheet(true)}><span>{L('付き添い', '동행')}</span><b>{seg === 'pickup' ? escort : L('自分', '본인')} ›</b></button>
              <div className="row"><span>{L('時間', '시간')}</span><b>{seg === 'pickup' ? '14:00' : '8:30'}</b></div>
              <div className="row"><span>{L('先生への伝言', '선생님께 전할 말')}</span><b>{L('なし', '없음')}</b></div>
            </div>
          </>
        )}
        {tab === 'history' && (
          <>
            <h1>{L('出欠履歴', '출결 기록')}</h1>
            <section className="card stats"><div><span>{L('出席', '출석')}</span><b>3{L('日', '일')}</b></div><div><span>{L('平均降園', '평균 하원')}</span><b>16:27</b></div></section>
            {h.doneAt && <div className="hist"><b>12/4</b><span>{L('降園', '하원')} {time(h.doneAt)}<small>{escort}</small></span></div>}
            {state.history.map((r) => <div className="hist" key={r.date}><b>{r.date.slice(5).replace('-', '/')}</b><span>{L('登園', '등원')} {r.arrival}　{L('降園', '하원')} {r.pickup}<small>{L('お迎え', '데리러 온 사람')}: {r.by}</small></span></div>)}
          </>
        )}
        {tab === 'agents' && <div className="g-agents">{agentsBody()}</div>}
      </div>
      <nav className="tabbar">
        {[['home', '⌂', 'ホーム', '홈'], ['history', '▤', '出欠履歴', '출결 기록'], ['schedule', '▣', '登降園管理', '등하원 관리'], ['agents', '☺', '代理人管理', '대리인 관리']].map(([v, ic, ja, ko]) => (
          <button key={v} className={tab === v ? 'on' : ''} onClick={() => go(v)}><i aria-hidden>{ic}</i>{L(ja, ko)}</button>
        ))}
      </nav>
      {sheet && (
        <div className="dim" onClick={() => setSheet(false)}>
          <div className="sheet" role="dialog" onClick={(e) => e.stopPropagation()}>
            <h2>{L('今日は誰がお迎えに行きますか？', '오늘은 누가 데리러 가나요?')}</h2>
            {[{ id: 'self', relation: L('自分', '본인'), name: '佐藤 美咲' }, ...state.agents].map((a) => (
              <button key={a.id} className={`option ${(pick ?? state.assignment.agentId) === a.id ? 'on' : ''}`} onClick={() => setPick(a.id)}><span><b>{a.relation}</b><small>{a.name}</small></span><i>✓</i></button>
            ))}
            <button className="cta" onClick={async () => { if (await act('change_assignment', { agentId: pick ?? state.assignment.agentId })) { setSheet(false); setPick(null); } }}>{L('この人に変更', '이 사람으로 변경')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
