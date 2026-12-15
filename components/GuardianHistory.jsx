'use client';
import { useEffect, useState } from 'react';

// 출결 기록 탭 — Figma 4187:14951 (S034~S054). 문구·수치는 Figma 그대로, 오늘 하원 상태와 담당자만 미션 상태를 따른다.
const G = '/assets/fig/g/';
const WEEK_ROW = [['29', 'x'], ['30', 'p'], ['1', 'p'], ['2', 'p'], ['3', 'w'], ['4', 'w'], ['5', 'x']];
const MONTH = [
  WEEK_ROW,
  [['6', 'e'], ['7', 'w'], ['8', 'w'], ['9', 'w'], ['10', 'w'], ['11', 'w'], ['12', 'e']],
  [['13', 'e'], ['14', 'w'], ['15', 'w'], ['16', 'w'], ['16', 'w'], ['18', 'w'], ['19', 'e']], // Figma 그대로(17 자리가 16)
  [['20', 'e'], ['21', 'w'], ['22', 'w'], ['23', 'w'], ['24', 'w'], ['25', 'w'], ['26', 'e']],
  [['27', 'e'], ['28', 'w'], ['29', 'w'], ['30', 'w'], ['31', 'w'], ['1', 'x'], ['2', 'x']], // 31일 뒤는 다음 달 1·2일(흐리게)
];

export default function GuardianHistory({ state, L, lang, first, onScreen }) {
  const [mode, setMode] = useState('day'); // day(S034) / week(S048) / month(S045)
  const [menu, setMenu] = useState(false); // 基準 메뉴(S036)
  const [seg, setSeg] = useState('arrival');
  const [flow, setFlow] = useState(false); // 登園の流れ 펼침(S035)
  const [tab, setTab] = useState('health'); // 일 보기 아래 탭(S034·S040·S041)
  const [open, setOpen] = useState(false); // 주·월 달력 펼침(S047·S050)
  const [list, setList] = useState('rec'); // 주·월 아래 탭(S045·S046)
  const [detail, setDetail] = useState(null); // 상세(S051~S054)
  const [day, setDay] = useState('0-4'); // 고른 날짜(행-열). 기본은 오늘 12월 3일
  const [dayOpen, setDayOpen] = useState(false); // 일 보기 달력 펼침

  const screen = detail ? 'g-history-detail' : mode === 'day' ? 'g-history' : `g-history-${mode}`;
  useEffect(() => { onScreen?.(screen); }, [screen, onScreen]);

  const h = state.handover;
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const escort = state.assignment.agentId === 'self' ? L('自分', '본인') : agent ? `${agent.relation} (${agent.name})` : '—';
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const week = (lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('');
  const [dr, dc] = day.split('-').map(Number);
  const isToday = day === '0-4';
  const dayNum = MONTH[dr][dc][0];
  const future = dr > 0 || dc > 4; // 오늘(3일)보다 뒤: 아직 기록이 없고 예정만 있음
  const dayLabel = isToday ? L('今日', '오늘') : L(`12月${dayNum}日`, `12월 ${dayNum}일`);
  const pick = (m) => { setMode(m); setMenu(false); setOpen(false); };

  const rows = (items) => <div className="gy-rows">{items.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>;
  const health = (
    <>
      <div className="gy-hcard">
        <img className="bg" src={`${G}health-card.svg`} alt="" />
        <p><small>{L('今日の健康', '오늘의 건강')}</small><b>{L('体調は良いです', '컨디션이 좋아요')}</b></p>
        <div className="fr"><div><img src={`${G}frog-heart.png`} alt="" /></div></div>
      </div>
      {rows([[L('昨夜の睡眠', '어젯밤 수면'), '21:00 ~ 7:00'], [L('朝ごはん', '아침밥'), L('普通', '보통')], [L('排便', '배변'), L('出ました', '했어요')], [L('機嫌', '기분'), L('良いです', '좋아요')], [L('今日のお願い', '오늘의 부탁'), L('いつも通り', '평소대로')]])}
    </>
  );
  const msg = (
    <div className="gy-msg">
      <div className="me"><small>{L('わたし · 09:12', '나 · 09:12')}</small><p>{L('今日は叔母がお迎えに行きます。水泳\nバッグも持たせてください', '오늘은 이모가 데리러 가요. 수영\n가방도 챙겨 주세요')}</p></div>
      <div className="gy-tch"><small>{L('先生 · 16:34', '선생님 · 16:34')}</small><p>{L('水泳バッグを持たせますね', '수영 가방 챙겨 보낼게요')}</p></div>
    </div>
  );
  const ext = (fee, span, fare) => (
    <div className="gy-ext">
      <b>{L('事前に準備しておきましょう', '미리 준비해 두세요')}</b><strong>{fee}</strong>
      {rows([[L('保育時間', '보육 시간'), '18:30'], [L('延長時間', '연장 시간'), span], [L('料金', '요금'), fare]])}
    </div>
  );
  const tabs = (items, cur, set, cls = '') => (
    <div className={`gy-tabs ${cls}`}>{items.map(([v, ja, ko]) => <button key={v} className={cur === v ? 'on' : ''} onClick={() => set(v)}>{L(ja, ko)}</button>)}</div>
  );
  const head = (label) => (
    <div className="gy-mrow">
      <div><img src={`${G}arrow-left.svg`} alt="" /><b>{label}</b><img src={`${G}arrow-right.svg`} alt="" /></div>
      <button onClick={() => setMenu(true)}>{{ day: L('日', '일'), week: L('週', '주'), month: L('年', '년') }[mode]}<img src={`${G}dd-chev.svg`} alt="" /></button>
    </div>
  );
  const legend = <div className="gs-legend v1"><span><i className="red" />{L('欠席', '결석')}</span><span><i className="red" />{L('早退', '조퇴')}</span><span><i className="red" />{L('遅刻', '지각')}</span></div>;

  if (detail) {
    const TL = [['07:45', L('健康情報を入力', '건강 정보 입력')], ['09:02', L('正門でQR認証・叔母', '정문에서 QR 인증・이모')], ['09:05', L('先生に引き渡し', '선생님께 인계')],
      ['13:10', L('先生が降園準備を開始', '선생님이 하원 준비 시작'), L('19:30に変更', '19:30으로 변경'), 'w'], ['18:00', L('通常保育時間終了', '기본 보육 시간 종료'), L('延長保育開始', '연장 보육 시작')],
      ['19:28', L('正門でQR認証・叔母', '정문에서 QR 인증・이모')], ['19:28', L('先生が降園準備を開始', '선생님이 하원 준비 시작')], ['19:30', L('引き渡し完了', '인계 완료'), L('延長保育終了', '연장 보육 종료')]];
    return (
      <div className="gyd">
        <div className="gyd-top"><button onClick={() => setDetail(null)} aria-label="back"><img src={`${G}back30.svg`} alt="" /></button><b>{L('12月2日 金曜日', '12월 2일 금요일')}</b></div>
        <div className="gyd-scroll">
          <h2>{L(`${first}は`, `${first}는`)}<br /><em>{L('11時間25分', '11시간 25분')}</em>{L('いました', ' 있었어요')}</h2>
          <div className="gyd-frog"><img src={`${G}frog-sheet.png`} alt="" /></div>
          <div className="gyd-times"><div><span>{L('登園', '등원')}</span><b>08:05</b></div><i /><div><span>{L('降園', '하원')}</span><b>19:30</b></div></div>
          {tabs([['rec', '記録', '기록'], ['health', '健康状態', '건강 상태'], ['msg', 'メッセージ', '메시지'], ['ext', '延長保育料', '연장 보육료']], detail, setDetail, 'd')}
          <div className="gyd-body">
            {detail === 'rec' && <ol className="gyd-tl">{TL.map(([t, s, sub, w], i) => <li key={i} className={`${sub ? 'two' : ''} ${w ? 'w' : ''}`}><img src={`${G}dot.svg`} alt="" /><time>{t}</time><span>{s}{sub && <small>{sub}</small>}</span></li>)}</ol>}
            {detail === 'health' && <div className="gy-pane">{health}</div>}
            {detail === 'msg' && <div className="gy-pane">{msg}</div>}
            {detail === 'ext' && ext('750円', L('1時間30分 (18:00〜19:30)', '1시간 30분 (18:00〜19:30)'), L('30分ごとに250円', '30분마다 250엔'))}
          </div>
        </div>
      </div>
    );
  }

  const summary = (
    <div className="gy-sum">
      <h3>{L('出欠まとめ', '출결 요약')}</h3>
      <div className="gh-head"><div className="gh-daycare"><div><img src={`${G}daycare.png`} alt="" /></div></div>
        <div><small>{L('12月の出欠', '12월 출결')}</small><h2><em>{L('3日', '3일')}</em>{L('出席しました', ' 출석했어요')}</h2></div></div>
      {rows([[L('登園', '등원'), L('平均 08:05', '평균 08:05')], [L('送ってくれた人', '데려다준 사람'), L('平均 16:22', '평균 16:22')], [L('欠席', '결석'), L('1日', '1일')], [L('登園の流れ', '등원 흐름'), '500円']])}
    </div>
  );
  const REC = [
    ['4', L('金曜日', '금요일'), ['8:05', '16:30'], true, true],
    ['3', L('木曜日', '목요일'), ['8:10', '16:30'], false, false],
    ['2', L('水曜日', '수요일'), ['8:05', '16:30'], true, true],
    ['1', L('火曜日', '화요일'), null, false, false],
  ];
  const records = list === 'rec'
    ? (
      <div className="gy-list">{REC.map(([d, wd, t, badge, fee]) => (
        <div key={d} className={`gy-item ${badge ? 'two' : ''}`} onClick={d === '2' ? () => setDetail('rec') : undefined} role={d === '2' ? 'button' : undefined}>
          <div className="d"><b>{d}</b><small>{wd}</small></div>
          <div className="m">{t ? <p>{L('登園', '등원')} {t[0]}<span>{L('降園', '하원')} {t[1]}</span></p> : <p>{L('欠席', '결석')}<span>{L('病院', '병원')}</span></p>}{badge && <em>{L('代理人変更', '대리인 변경')}</em>}</div>
          <div className="r">{fee && <p><b>+250円</b><small>{L('延長保育料', '연장 보육료')}</small></p>}<img src={`${G}row-chev.svg`} alt="" /></div>
        </div>
      ))}</div>
    )
    : (
      <div className="gy-ext m">
        <b>{L('12月の延長保育料', '12월 연장 보육료')}</b><strong>500円 ~</strong>
        {rows([[L('延長回数', '연장 횟수'), L('3回', '3회')], [L('延長時間', '연장 시간'), L('30分ごとに250円', '30분마다 250엔')], [L('料金', '요금'), '2,500円'], [L('請求', '청구'), L('翌月の保育料と一緒に', '다음 달 보육료와 함께')]])}
      </div>
    );

  return (
    <>
      <div className="gyh"><b>{first}<img src={`${G}chev-down2.svg`} alt="" /></b>{menu && <img className="mb" src={`${G}meatball.svg`} alt="" />}</div>
      <div className={`gy is-${mode}`} data-scroll>
        {mode === 'day' && (
          <>
            <section className="gy-cal">
              <div className="gs-grid">
                {head(L('2026年12月', '2026년 12월'))}
                <div className="gs-week">{week.map((x) => <span key={x}>{x}</span>)}</div>
                {(dayOpen ? MONTH : [WEEK_ROW]).map((r, ri) => (
                  <div key={ri} className="gs-days">{r.map(([n, k], ci) => {
                    const key = `${ri}-${ci}`; const on = key === day; const can = k === 'p' || k === 'w';
                    return <span key={ci} className={on ? 'sel' : k} role={can ? 'button' : undefined} onClick={can ? () => setDay(key) : undefined}>{on && <img src={`${G}cal-frog2.svg`} alt="" />}<em>{n}</em></span>;
                  })}</div>
                ))}
                {!dayOpen && <i className="gs-dot red" />}
              </div>
              {!dayOpen && legend}
              <img className="gs-more" src={`${G}${dayOpen ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={() => setDayOpen((v) => !v)} />
              <div className="gy-card">
                <div className="gh-tabs">{[['arrival', '登園', '등원'], ['pickup', '降園', '하원']].map(([v, ja, ko]) => <button key={v} className={seg === v ? 'on' : ''} onClick={() => setSeg(v)}>{L(ja, ko)}</button>)}</div>
                <div className="gy-cbody">
                  <div className="gh-head"><div className="gh-daycare"><div><img src={`${G}daycare.png`} alt="" /></div></div>
                    <div><small>{dayLabel}{seg === 'arrival' ? L('の登園', '의 등원') : L('の降園', '의 하원')}</small>
                      <h2>{future
                        ? (seg === 'arrival' ? <><em>08:30</em>{L('に登園予定です', '에 등원 예정이에요')}</> : <><em>14:00</em>{L('にお迎え予定です', '에 데리러 갈 예정이에요')}</>)
                        : seg === 'arrival'
                        ? <><em>08:05</em>{L('に登園しました', '에 등원했어요')}</>
                        : isToday && h.state === 'done' ? <><em>{time(h.doneAt)}</em>{L('に引き渡しました', '에 인계했어요')}</>
                          : isToday ? <><em>14:00</em>{L('にお迎え予定です', '에 데리러 갈 예정이에요')}</> : <><em>16:30</em>{L('に降園しました', '에 하원했어요')}</>}</h2></div></div>
                  <div className="gy-rows">
                    {seg === 'arrival'
                      ? <div><span>{future ? L('送る人', '데려다줄 사람') : L('送ってくれた人', '데려다준 사람')}</span><b>{isToday ? escort : L('自分', '본인')}</b></div>
                      : <div><span>{future ? L('お迎えに行く人', '데리러 갈 사람') : L('お迎えの人', '데리러 간 사람')}</span><b>{isToday ? escort : L('自分', '본인')}</b></div>}
                    {!future && <div className="fl" onClick={() => setFlow((v) => !v)}><span>{seg === 'arrival' ? L('登園の流れ', '등원 흐름') : L('降園の流れ', '하원 흐름')}</span><b>{seg === 'arrival' ? '07:45 ~ 08:05' : isToday ? '13:10 ~ 14:00' : '16:10 ~ 16:30'}<img className={flow ? 'up' : ''} src={`${G}flow-chev.svg`} alt="" /></b></div>}
                  </div>
                  {flow && !future && <ol className="gh-line gy-line">{(seg === 'arrival'
                    ? [['07:45', L('健康情報を入力', '건강 정보 입력')], ['09:02', L('正門でQR認証・叔母(ゆい)', '정문에서 QR 인증・이모(유이)')], ['09:12', L('先生に引き渡し', '선생님께 인계')]]
                    : [[isToday ? '13:10' : '16:10', L('先生が降園準備を開始', '선생님이 하원 준비 시작')], [isToday ? '13:58' : '16:28', isToday ? L(`正門でQR認証・${agent?.relation || '自分'}`, `정문에서 QR 인증・${agent?.relation || '본인'}`) : L('正門でQR認証・自分', '정문에서 QR 인증・본인')], [isToday ? '14:00' : '16:30', L('引き渡し完了', '인계 완료')]]
                  ).map(([t, s], i) => <li key={i} className={seg === 'pickup' && isToday && h.state !== 'done' && i > 0 ? '' : 'on'}><img src={`${G}dot.svg`} alt="" /><time>{t}</time><span>{s}</span></li>)}</ol>}
                </div>
              </div>
            </section>
            {tabs([['health', '健康状態', '건강 상태'], ['msg', 'メッセージ', '메시지'], ['ext', '延長保育料', '연장 보육료']], tab, setTab)}
            {tab === 'health' && <div className="gy-pane">{health}</div>}
            {tab === 'msg' && <div className="gy-pane">{msg}</div>}
            {tab === 'ext' && ext('250円', L('30分 (18:30〜19:00)', '30분 (18:30〜19:00)'), L('30分ごとに250円い', '30분마다 250엔'))}
          </>
        )}
        {mode === 'week' && (
          <>
            <section className="gy-cal w">
              <div className="gs-grid">
                {head('11. 29 ~ 12. 05')}
                <div className="gs-week">{week.map((x) => <span key={x}>{x}</span>)}</div>
                {(open ? MONTH : [WEEK_ROW]).map((r, ri) => <div key={ri} className={`gs-days ${ri === 0 ? 'band' : ''}`}>{r.map(([n, k], ci) => <span key={ci} className={ri === 0 && ci > 0 && ci < 6 ? (ci === 1 ? 'p' : 'w') : k}><em>{n}</em></span>)}</div>)}
                {!open && <i className="gs-dot red" />}
              </div>
              {!open && legend}
              <img className="gs-more" src={`${G}${open ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={() => setOpen((v) => !v)} />
              {summary}
            </section>
            {tabs([['rec', '記録', '기록'], ['ext', '延長保育料', '연장 보육료']], list, setList)}
            {records}
          </>
        )}
        {mode === 'month' && (
          <>
            <section className="gy-cal m">
              {head(L('2026年12月', '2026년 12월'))}
              <div className="gy-months">{(open ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [7, 8, 9, 10, 11, 12]).map((m) => <span key={m} className={m === 12 ? 'sel' : ''}>{m === 12 && <img src={`${G}cal-frog34.svg`} alt="" />}<em>{L(`${m}月`, `${m}월`)}</em></span>)}</div>
              <img className="gs-more" src={`${G}${open ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={() => setOpen((v) => !v)} />
              {summary}
            </section>
            {tabs([['rec', '記録', '기록'], ['ext', '延長保育料', '연장 보육료']], list, setList)}
            {records}
          </>
        )}
      </div>
      {menu && (
        <div className="gy-menu-dim" onClick={() => setMenu(false)}>
          <div className="gy-menu" onClick={(e) => e.stopPropagation()}>
            <span>{L('基準', '기준')}</span>
            {[['day', '日で見る', '일로 보기'], ['week', '週で見る', '주로 보기'], ['month', '月で見る', '월로 보기']].map(([v, ja, ko]) => <button key={v} onClick={() => pick(v)}>{L(ja, ko)}</button>)}
          </div>
        </div>
      )}
    </>
  );
}
