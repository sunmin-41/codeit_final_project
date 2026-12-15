'use client';
import { useState } from 'react';
import { validateAgent } from '@/lib/domain';
import { useLang } from './Lang';
import GuardianSchedule from './GuardianSchedule';
import GuardianHistory from './GuardianHistory';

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
  const [sub, setSub] = useState('g-schedule-pickup'); // 등하원 관리 안에서 보고 있는 화면(시트·팝업 포함)
  const [hsub, setHsub] = useState('g-history'); // 출결 기록 안에서 보고 있는 화면
  const [view, setView] = useState({ name: 'list' });
  const child = state.children[0];
  const first = child.kana.split(' ')[1] || child.kana; // Figma: 「はると」(히라가나)
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const escortName = state.assignment.agentId === 'self' ? '' : agent?.relation;
  const escort = state.assignment.agentId === 'self' ? L('自分', '본인') : agent ? `${agent.relation}(${agent.name})` : '—';
  const h = state.handover;
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const go = (t) => { setTab(t); setView({ name: 'list' }); setSheet(false); };
  const errorText = (code) => ({
    required: L('入力してください', '입력해 주세요'), kana: L('ひらがな、またはカタカナで入力してください', '히라가나 또는 가타카나로 입력해 주세요'),
    phone: L('正しい電話番号を入力してください', '올바른 전화번호를 입력해 주세요'), date: L('正しい日付を入力してください', '올바른 날짜를 입력해 주세요'),
    underage: L('18歳未満の方は登録できません', '18세 미만은 등록할 수 없어요'), too_long: L('長すぎます', '너무 길어요'),
  }[code]);

  const screen = tab === 'schedule' ? sub : tab === 'history' ? hsub : tab === 'agents' ? `g-agents-${view.name}${view.name === 'form' ? `-${view.step}` : ''}` : tab === 'schedule' ? `g-schedule-${seg}` : `g-${tab}`;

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
      {tab !== 'schedule' && tab !== 'history' && <div className={`g-scroll ${tab === 'home' ? 'is-home' : ''}`} data-scroll>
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
                  <button onClick={() => { go('schedule'); setSeg('pickup'); setSheet('escort'); }}>{L('代理人を指定', '대리인 지정')}</button>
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
        {tab === 'agents' && <div className="g-agents">{agentsBody()}</div>}
      </div>}
      <nav className="gtab">
        {[['home', 'tab-home', 'ホーム', '홈'], ['history', 'tab-hist', '出欠履歴', '출결 기록'], ['schedule', 'tab-sched', '登降園管理', '등하원 관리'], ['agents', 'tab-agents', '代理人管理', '대리인 관리']].map(([v, ic, ja, ko]) => (
          <button key={v} className={tab === v ? 'on' : ''} onClick={() => go(v)}><img src={`${G}${ic}${tab === v ? '-on' : ''}.svg`} alt="" />{L(ja, ko)}</button>
        ))}
        <i className="gtab-home" />
      </nav>
      {tab === 'history' && <GuardianHistory {...{ state, L, lang, first }} onScreen={setHsub} />}
      {tab === 'schedule' && <GuardianSchedule {...{ state, act, L, lang, first, seg, setSeg }} open={sheet} setOpen={setSheet} onScreen={setSub} />}
    </div>
  );
}
