'use client';
import { useState } from 'react';
import { validateAgent } from '@/lib/domain';
import { useLang } from './Lang';

const G = '/assets/fig/g/';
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
  const [homeSeg, setHomeSeg] = useState('pickup'); // 홈 카드 탭: 등원(S032) / 하원(S033)
  const [sheet, setSheet] = useState(false);
  const [pick, setPick] = useState(null);
  const [draft, setDraft] = useState({}); // 등하원 관리: 시트에서 고른 사람(제출 전) {arrival, pickup}
  const [confirm, setConfirm] = useState(false);
  const [view, setView] = useState({ name: 'list' });
  const child = state.children[0];
  const first = child.kana.split(' ')[1] || child.kana; // Figma: 「はると」(히라가나)
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const escortName = state.assignment.agentId === 'self' ? '' : agent?.relation;
  const escort = state.assignment.agentId === 'self' ? L('自分', '본인') : agent ? `${agent.relation}(${agent.name})` : '—';
  const h = state.handover;
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const go = (t) => { setTab(t); setView({ name: 'list' }); setSheet(false); setConfirm(false); };
  const errorText = (code) => ({
    required: L('入力してください', '입력해 주세요'), kana: L('ひらがな、またはカタカナで入力してください', '히라가나 또는 가타카나로 입력해 주세요'),
    phone: L('正しい電話番号を入力してください', '올바른 전화번호를 입력해 주세요'), date: L('正しい日付を入力してください', '올바른 날짜를 입력해 주세요'),
    underage: L('18歳未満の方は登録できません', '18세 미만은 등록할 수 없어요'), too_long: L('長すぎます', '너무 길어요'),
  }[code]);

  const screen = confirm ? 'g-change-confirm' : sheet ? 'g-change-sheet' : tab === 'agents' ? `g-agents-${view.name}${view.name === 'form' ? `-${view.step}` : ''}` : tab === 'schedule' ? `g-schedule-${seg}` : `g-${tab}`;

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
    <div className={`g is-${tab}`} data-screen={screen}>
      <div className="gsb"><span>9:41</span><i /><div><img src={`${G}sb-cell.svg`} alt="" /><img src={`${G}sb-wifi.svg`} alt="" /><img src={`${G}sb-battery.svg`} alt="" /></div></div>
      {tab === 'home' && <div className="ghd"><b>{first}<img src={`${G}chev-down.svg`} alt="" /></b><span><img src={`${G}bell.svg`} alt="" /><img src={`${G}person.svg`} alt="" /></span></div>}
      {tab !== 'schedule' && <div className={`g-scroll ${tab === 'home' ? 'is-home' : ''}`} data-scroll>
        {tab === 'home' && (
          // Figma 4187:14827 (S033) 홈_하원_기본
          <div className="gh">
            <div className="gh-bubble">
              <img className="gh-bubble-bg" src={`${G}bubble.svg`} alt="" />
              <div className="gh-frog"><img src={`${G}frog-sheet.png`} alt="" /></div>
              <p>{L('今日は', '오늘은 ')}<b>14:00</b>{L(`に\n${first}をお迎えに行く日です！`, `에\n${first}를 데리러 가는 날이에요!`)}</p>
            </div>
            <section className="gh-card">
              <div className="gh-tabs">
                <button className={homeSeg === 'arrival' ? 'on' : ''} onClick={() => setHomeSeg('arrival')}>{L('登園', '등원')}</button>
                <button className={homeSeg === 'pickup' ? 'on' : ''} onClick={() => setHomeSeg('pickup')}>{L('降園', '하원')}</button>
              </div>
              <div className="gh-body">
                <div className="gh-head">
                  <div className="gh-daycare"><div><img src={`${G}daycare.png`} alt="" /></div></div>
                  {homeSeg === 'arrival'
                    ? <div><small>{L('今日の登園', '오늘의 등원')}</small><h2><em>9:12</em>{L('に着きました！', '에 도착했어요!')}</h2></div>
                    : <div><small>{L('今日の降園', '오늘의 하원')}</small>
                      <h2>{h.state === 'done' ? <><em>{time(h.doneAt)}</em>{L('に引き渡しました', '에 인계했어요')}</> : <><em>14:00</em>{L('にお迎え予定です', '에 데리러 갈 예정이에요')}</>}</h2></div>}
                </div>
                <ol className="gh-line">
                  {(homeSeg === 'arrival'
                    ? [['07:45', L('健康情報を入力', '건강 정보 입력')], ['09:02', L('正門でQR認証・叔母(ゆい)', '정문에서 QR 인증・이모(유이)')], ['09:12', L('先生に引き渡し', '선생님께 인계')]].map(([v, s]) => [v, s, true])
                    : [[h.verifiedAt, L('正門でQR認証', '정문에서 QR 인증')], [h.prepAt, L('降園準備を開始', '하원 준비 시작')], [h.doneAt, L('先生から引き取り', '선생님께 인계')]]).map(([at, label, fixed], i) => (
                    <li key={i} className={at ? 'on' : ''}><img src={`${G}dot.svg`} alt="" /><time>{fixed ? at : time(at)}</time><span>{label}{!fixed && i === 0 && at && escortName ? `・${escortName}` : ''}</span></li>
                  ))}
                </ol>
                <img className="gh-tl a" src={`${G}tl-line.svg`} alt="" /><img className="gh-tl b" src={`${G}tl-line.svg`} alt="" />
                {homeSeg === 'arrival'
                  ? <div className="gh-msg"><span>{L('先生からのメッセージが', '선생님에게서 온 메시지가 ')}<b>{L('3つ', '3개')}</b>{L('あります', ' 있어요')}</span><img src={`${G}chev-right-green.svg`} alt="" /></div>
                  : <div className="gh-msg"><span>{L('先生に', '선생님께 ')}<b>{L('お伝えしたいこと', '전하고 싶은 말')}</b>{L('はありますか？', '이 있나요?')}</span><img src={`${G}chev-right-green.svg`} alt="" /></div>}
              </div>
              {homeSeg === 'arrival'
                ? <div className="gh-actions off"><button disabled>{L('登園時間変更', '등원 시간 변경')}</button><i /><button disabled>{L('代理人の変更', '대리인 변경')}</button></div>
                : <div className="gh-actions">
                  <button onClick={() => go('schedule')}>{L('降園時間を変更', '하원 시간 변경')}</button><i />
                  <button onClick={() => { go('schedule'); setSeg('pickup'); setSheet(true); }}>{L('代理人を指定', '대리인 지정')}</button>
                </div>}
            </section>
            <section className="gh-notice">
              <small>{L('園からのお知らせ', '원에서 온 알림')}</small>
              <div className="gh-notice-img"><div><img src={`${G}notice.png`} alt="" /><i /></div></div>
              <div className="gh-notice-text">
                <p className="nt">{L('🏃 10月12日（日）うんどうかいのお知らせ', '🏃 10월 12일(일) 운동회 안내')}<img src={`${G}new-dot.svg`} alt="" /></p>
                <p className="d">{L('10月12日（日）に、幼稚園のうんどうじょうで「うんどうかい」を開催します。\n 子どもたちは毎日、元気いっぱい練習をがんばっています。\n 当日はぜひ、あたたかい応援をよろしくお願いします！', '10월 12일(일) 유치원 운동장에서 「운동회」를 열어요.\n 아이들은 매일 열심히 연습하고 있어요.\n 당일 따뜻한 응원 부탁드려요!')}</p>
                <img className="hl" src={`${G}hline2.svg`} alt="" />
                <p className="more">{L('もっと見る', '더보기')}</p>
              </div>
            </section>
          </div>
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
      </div>}
      <nav className="gtab">
        {[['home', 'tab-home', 'ホーム', '홈'], ['history', 'tab-hist', '出欠履歴', '출결 기록'], ['schedule', 'tab-sched', '登降園管理', '등하원 관리'], ['agents', 'tab-agents', '代理人管理', '대리인 관리']].map(([v, ic, ja, ko]) => (
          <button key={v} className={tab === v ? 'on' : ''} onClick={() => go(v)}><img src={`${G}${ic}${tab === v ? '-on' : ''}.svg`} alt="" />{L(ja, ko)}</button>
        ))}
        <i className="gtab-home" />
      </nav>
      {tab === 'schedule' && (() => {
        const people = [{ id: 'self', relation: L('自分', '본인'), name: '佐藤 美咲', kana: 'さとう みさき', photo: `${G}self.png` }, ...state.agents];
        const cur = seg === 'pickup' ? state.assignment.agentId : 'self';
        const chosen = draft[seg] ?? cur;
        const person = people.find((x) => x.id === chosen);
        const changed = chosen !== cur;
        const picked = people.find((x) => x.id === (pick ?? chosen));
        const row = (label, value, strong, onClick) => (
          <div className="gs-row" onClick={onClick}><span>{label}</span><b className={strong ? 'on' : ''}>{value}<img src={`${G}row-chev.svg`} alt="" /></b></div>
        );
        return (
          <>
            <div className="gsh">
              <b>{first}<img src={`${G}chev-down2.svg`} alt="" /></b>
              <span className="gs-toggle"><i className="on">{L('出席', '출석')}</i><i>{L('欠席', '결석')}</i></span>
            </div>
            <div className="gs">
              <div className="gs-cal">
                <div className="gs-grid">
                  <div className="gs-month"><img src={`${G}arrow-left.svg`} alt="" /><b>2026{L('年', '년 ')}12{L('月', '월')}</b><img src={`${G}arrow-right.svg`} alt="" /></div>
                  <div className="gs-week">{(lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('').map((d) => <span key={d}>{d}</span>)}</div>
                  <div className="gs-days">{[['29', 'x'], ['30', 'p'], ['1', 'p'], ['2', 'p'], ['3', 'sel'], ['4', 'f'], ['5', 'x']].map(([d, c]) => (
                    <span key={d} className={c}>{c === 'sel' && <img src={`${G}cal-frog.svg`} alt="" />}<em>{d}</em></span>
                  ))}</div>
                  <i className="gs-dot red" /><i className="gs-dot org" />
                </div>
                <div className="gs-legend"><span><i className="blue" />{L('ママ (美咲)', '엄마 (미사키)')}</span><span><i className="red" />{L('パパ (健太)', '아빠 (겐타)')}</span><span><i className="org" />{L('叔母(ゆい)', '이모(유이)')}</span></div>
                <img className="gs-more" src={`${G}cal-chev.svg`} alt="" />
              </div>
              <div className="gs-card">
                <div className="gh-tabs">{[['arrival', '登園', '등원'], ['pickup', '降園', '하원']].map(([v, ja, ko]) => <button key={v} className={seg === v ? 'on' : ''} onClick={() => setSeg(v)}>{L(ja, ko)}</button>)}</div>
                <div className="gs-body">
                  <div className="gs-head">
                    <small>{seg === 'pickup' ? L('12月3日 登園の付き添い', '12월 3일 등원 동행') : L('12月4日 登園の付き添い', '12월 4일 등원 동행')}</small>
                    <h2><em>{seg === 'pickup' ? '14:00' : '8:30'}</em>{seg === 'pickup' ? L('降園予定', '하원 예정') : L('登園予定', '등원 예정')}</h2>
                  </div>
                  <div className="gs-rows">
                    {seg === 'arrival' && row(L('今日の体調', '오늘의 컨디션'), L('体温を入力するだけです', '체온만 입력하면 돼요'), false)}
                    {row(L('付き添い', '동행'), person.relation, true, () => { setPick(chosen); setSheet(true); })}
                    {row(L('登園時間', '등원 시간'), seg === 'pickup' ? '14:00' : '8:30', true)}
                    {row(L('先生への伝言', '선생님께 전할 말'), L('なし', '없음'), false)}
                  </div>
                </div>
              </div>
              {seg === 'arrival' && !changed
                ? <button className="gs-cta" disabled>{L('健康情報を入力してください', '건강 정보를 입력해 주세요')}</button>
                : <button className="gs-cta" disabled={!changed} onClick={() => setConfirm(true)}>{L('提出する', '제출하기')}</button>}
            </div>
            {sheet && (
              <div className="gdim" onClick={() => { setSheet(false); setPick(null); }}>
                <div className="gsheet" role="dialog" onClick={(e) => e.stopPropagation()}>
                  <img className="handle" src={`${G}handle.svg`} alt="" />
                  <div className="gsheet-list">
                    <h2>{seg === 'pickup' ? L('今日は誰がお迎えに行きますか？', '오늘은 누가 데리러 가나요?') : L('今日は誰が送りますか？', '오늘은 누가 데려다주나요?')}</h2>
                    {people.map((a) => (
                      <button key={a.id} className="gsheet-p" onClick={() => setPick(a.id)}>
                        <img className="ph" src={a.photo} alt="" />
                        <span><b>{a.relation}</b><small>{a.name} ({a.kana})</small></span>
                        <img className="ck" src={`${G}${(pick ?? chosen) === a.id ? 'check-on' : 'check-off'}.svg`} alt="" />
                      </button>
                    ))}
                    <div className="gsheet-add"><i><img src={`${G}plus.svg`} alt="" /></i>{L('代理人を追加', '대리인 추가')}</div>
                  </div>
                  <button className="gsheet-cta" onClick={() => { setDraft((d) => ({ ...d, [seg]: pick ?? chosen })); setSheet(false); setPick(null); }}>{L(`${picked?.relation}に変更`, `${picked?.relation}(으)로 변경`)}</button>
                </div>
              </div>
            )}
            {confirm && (
              <div className="gdim">
                <div className="gmodal" role="dialog">
                  <img className="handle" src={`${G}handle2.svg`} alt="" />
                  <div className="gmodal-in">
                    <div className="gmodal-t"><h2>{L('変更前にご確認ください', '변경 전에 확인해 주세요')}</h2><p>{L(`12月4日 (金) は${person.relation}が送ります`, `12월 4일 (금)은 ${person.relation}이(가) 데려다줘요`)}</p></div>
                    <div className="gmodal-items">
                      <div><i className="ic1"><img src={`${G}m-ic1.svg`} alt="" /></i><span><b>{L(`この日は${person.relation}に変わります`, `이날은 ${person.relation}(으)로 바뀌어요`)}</b><small>{L('代理人の設定より優先されます', '대리인 설정보다 우선돼요')}</small></span></div>
                      <div><img className="ic2" src={`${G}m-ic2.svg`} alt="" /><span><b>{L('朝に健康情報の入力が必要です', '아침에 건강 정보 입력이 필요해요')}</b><small>{L(`入力がないと${person.relation}が送ることはできません`, `입력하지 않으면 ${person.relation}이(가) 데려다줄 수 없어요`)}</small></span></div>
                    </div>
                    <button className="gmodal-cta" onClick={async () => {
                      if (seg !== 'pickup' || await act('change_assignment', { agentId: chosen })) { setConfirm(false); setDraft((d) => ({ ...d, [seg]: undefined })); }
                    }}>{L('この内容で変更', '이 내용으로 변경')}</button>
                  </div>
                  <button className="gmodal-close" onClick={() => setConfirm(false)}>{L('閉じる', '닫기')}</button>
                </div>
              </div>
            )}
          </>
        );
      })()}
    </div>
  );
}
