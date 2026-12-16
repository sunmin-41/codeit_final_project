'use client';
import { useEffect, useState } from 'react';
import { relOf as rel, kanaOf, ro, ga } from './gko';

// 보호자 앱 · 登降園管理 (Figma S001~S031)
const G = '/assets/fig/g/';
const USUAL = { arrival: 8 * 60 + 30, pickup: 18 * 60 + 30 }; // 평소 등원·하원 시각(분)
const EXT_FROM = 18 * 60; // 연장보육 시작(18:00 이후)
const fmt = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const toMin = (s) => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
// 시·분 고르기(위아래 숫자를 누르면 한 칸씩). step(dm)에 분 단위 변화량을 넘긴다
const picker = (t, step) => (
  <div className="gt-picker">
    <div className="gt-side"><button onClick={() => step(-60)}>{(Math.floor(t / 60) + 23) % 24}</button><button onClick={() => step(-1)}>{(t % 60 + 59) % 60}</button></div>
    <div className="cur"><span>{Math.floor(t / 60)}</span><span>{String(t % 60).padStart(2, '0')}</span></div>
    <div className="gt-side"><button onClick={() => step(60)}>{(Math.floor(t / 60) + 1) % 24}</button><button onClick={() => step(1)}>{(t % 60 + 1) % 60}</button></div>
  </div>
);
const dur = (m, L) => {
  const h = Math.floor(m / 60); const mm = m % 60;
  return L(`${h ? `${h}時間` : ''}${mm ? `${mm}分` : ''}`, `${h ? `${h}시간` : ''}${mm ? ` ${mm}분` : ''}`.trim());
};
// 12월 달력: [날짜, 종류] x=다른 달·주말 흐림, p=지난 날, w=평일, e=주말
const MONTH = [
  [['29', 'x'], ['30', 'p'], ['1', 'p'], ['2', 'p'], ['3', 'w'], ['4', 'w'], ['5', 'x']],
  [['6', 'e'], ['7', 'w'], ['8', 'w'], ['9', 'w'], ['10', 'w'], ['11', 'w'], ['12', 'e']],
  [['13', 'x'], ['14', 'w'], ['15', 'w'], ['16', 'w'], ['17', 'w'], ['18', 'w'], ['19', 'x']],
  [['20', 'e'], ['21', 'w'], ['22', 'w'], ['23', 'w'], ['24', 'w'], ['25', 'w'], ['26', 'e']],
  [['27', 'e'], ['28', 'w'], ['29', 'w'], ['30', 'w'], ['31', 'w'], ['1', 'x'], ['2', 'x']], // 31일 뒤는 다음 달 1·2일(흐리게)
];
// 펼친 달력의 점(행, 열, 색)
// KR 새 디자인(4449:12526): 접힘·펼침 모두 1일 아래 점 하나(엄마)
const DOTS_OPEN = [[0, 1, 'red']];
const DOTS_SHUT = [[0, 1, 'red']];
// 제출한 날짜별 설정 { 'pickup:4': {escort, time, msg} } — 탭을 옮겨도 유지
let SAVED = {};
const DOT_COLOR = { self: 'red', 'guardian-papa': 'org' };

export default function GuardianSchedule({ state, act, L, lang, first, seg, setSeg, open, setOpen, onScreen }) {
  const [calOpen, setCalOpen] = useState(false);
  const [sel, setSel] = useState(['3']); // 고른 날짜(첫 행 key 기준 'r-c')
  const [draft, setDraft] = useState({ arrival: {}, pickup: {} }); // 제출 전 변경 {escort, time, msg, reason...}
  const [pick, setPick] = useState(null);
  const [tmp, setTmp] = useState(null); // 시트 안에서만 쓰는 임시 값
  const [health, setHealth] = useState(null); // 입력 완료된 건강 정보
  const [hp, setHp] = useState(null); // 건강 정보 입력 페이지(열려 있으면 값)
  const [confirm, setConfirm] = useState(false);
  const [absent, setAbsent] = useState(false); // 상단 出席/欠席
  const [saved, setSavedState] = useState(SAVED);
  const setSaved = (v) => { SAVED = v; setSavedState(v); };
  const [tp, setTp] = useState(null); // 건강 입력의 시각 고르기 시트 {key, v:[분...]}

  const people = [{ id: 'self', relation: '自分', name: '佐藤 美咲', kana: 'さとう みさき', photo: `${G}self.png` }, ...state.agents];
  const d = draft[seg];
  const dayKey = (r, c) => (r === 0 ? MONTH[0][c][0] : `${r}-${c}`);
  const posOf = (key) => (key.includes('-') ? key.split('-').map(Number) : [0, MONTH[0].findIndex((x) => x[0] === key)]);
  const dayNum = (key) => { const [r, c] = posOf(key); return r * 7 + c; };
  const dayLabel = (key) => (key.includes('-') ? MONTH[key.split('-')[0]][key.split('-')[1]][0] : key);
  const daysSorted = [...sel].sort((x, y) => dayNum(x) - dayNum(y));
  const b = saved[`${seg}:${daysSorted[0]}`] || {}; // 첫 날짜에 이미 적용된 설정
  const cur = b.escort ?? (seg === 'pickup' ? state.assignment.agentId : 'self');
  const chosen = d.escort ?? cur;
  const person0 = people.find((x) => x.id === chosen) || people[0];
  const person = { ...person0, relation: rel(person0, lang) }; // 「ファミサポ (提供会員)」은 짧게, 한국어는 KR 표기
  const relOf = (id) => rel(people.find((x) => x.id === id), lang);
  const isDefaultDay = sel.length === 1 && sel[0] === '3';
  const usual = USUAL[seg];
  const baseTime = b.time ?? usual; // 적용된 시각, 없으면 평소 시각
  const time = d.time ?? baseTime;
  const changed = absent || d.escort !== undefined && d.escort !== cur || d.time !== undefined && d.time !== baseTime || !!d.msg && d.msg !== b.msg || (seg === 'arrival' && !!health);
  const set = (patch) => setDraft((x) => ({ ...x, [seg]: { ...x[seg], ...patch } }));

  const screen = hp ? 'g-health' : confirm ? 'g-change-confirm' : open === 'escort' ? 'g-change-sheet' : open === 'time' ? 'g-time-sheet' : open === 'msg' ? 'g-msg-sheet' : `g-schedule-${seg}${calOpen ? '-cal' : ''}`;
  useEffect(() => { onScreen(screen); }, [screen, onScreen]);
  useEffect(() => { // 홈에서 시트를 열고 들어온 경우 임시 값 준비
    if (open === 'escort') setPick(chosen);
    if (open === 'time' && !tmp) setTmp({ t: time, reason: d.reason ?? null, infect: d.infect ?? null, file: d.file ?? false, note: d.note ?? '' });
    if (open === 'msg' && !tmp) setTmp({ msg: d.msg ?? '' });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setOpen(false); setPick(null); setTmp(null); };


  // KR: 왼쪽 아이콘 + 이름 + 값(굵게/초록/회색)
  const row = (icon, label, value, cls, onClick) => (
    <div className="gs-row" onClick={onClick}><img className={`gs-ic gs-ic-${icon}`} src={`${G}ic-${icon}.svg`} alt="" /><span>{label}</span><b className={cls || ''}>{value}<img src={`${G}row-chev.svg`} alt="" /></b></div>
  );
  const msgNow = d.msg ?? b.msg;
  const healthText = health ? `${health.temp}${L('℃', '°C')}` : isDefaultDay ? L('体温を入力するだけです', '체온만 입력하면 돼요') : L('当日の朝に入力してください', '당일 아침에 입력해 주세요');
  const healthCls = health || !isDefaultDay ? 'on' : 'green';
  // 확인 모달의 날짜: 「12月8日 (火), 9日 (水)」 (2026년 12월 1일은 화요일)
  const WD = lang === 'ko' ? '일월화수목금토' : '日月火水木金土';
  const days = isDefaultDay ? [3] : daysSorted.map((k) => Number(dayLabel(k)));
  const dateOf = (sp) => days.map((n, i) => `${i ? '' : L('12月', '12월 ')}${n}${L('日', '일')}${sp}(${WD[(n + 1) % 7]})`).join(', ');
  const dateText = lang === 'ko' ? dateOf('') : dateOf(' '); // KR 모달: 「12월 8일(화), 9일(수)」
  const headText = days.length > 1 ? L(`${days.length}日を選択しました`, `${days.length}일을 선택했어요`) : `${L('12月', '12월 ')}${days[0]}${L('日', '일')} (${WD[(days[0] + 1) % 7]})`; // 여러 날이면 고른 날 수
  const ctaHealth = seg === 'arrival' && !changed && !absent;

  // ── 시간 변경 시트(S017~S025)
  const timeSheet = () => {
    const t = tmp?.t ?? time;
    const diff = t - usual;
    const step = (dm) => setTmp((x) => ({ ...x, t: Math.max(6 * 60, Math.min(21 * 60, (x?.t ?? time) + dm)) }));
    const late = seg === 'arrival' && diff > 0;
    const early = seg === 'pickup' && diff < 0;
    const ext = seg === 'pickup' && t > EXT_FROM && t > usual; // 평소보다 늦게 데리러 갈 때 연장보육 신청
        const extMin = t - EXT_FROM; const fee = Math.ceil(extMin / 30) * 250;
    const chips = (label, opts, key, wide) => (
      <div className="gt-q"><p>{label}</p><div className={`gt-chips ${wide ? 'wide' : ''}`}>{opts.map(([v, ja, ko]) => <button key={v} className={tmp?.[key] === v ? 'on' : ''} onClick={() => setTmp((x) => ({ ...x, [key]: v }))}>{L(ja, ko)}</button>)}</div></div>
    );
    const reasons = [['hospital', '通院', '병원 진료'], ['family', '家庭の用事', '가정 사정'], ['other', 'その他', '기타']];
    const ok = !((early || late) && !tmp?.reason) && !(early && tmp?.reason === 'other' && !tmp.note);
    return (
      <div className="gdim" onClick={close}>
        <div className={`gsheet gt ${late || early || ext ? 'more' : ''}`} role="dialog" onClick={(e) => e.stopPropagation()}>
          <img className="handle" src={`${G}handle2.svg`} alt="" />
          <div className="gt-body">
            <h2>{seg === 'pickup' ? L('今日は何時に降園しますか？', '오늘 몇 시에 하원하나요?') : L('今日は何時に登園しますか？', '오늘 몇 시에 등원하나요?')}</h2>
            <div className="gt-main">
              <div className="gt-pick">
                <div className="gt-picker">
                  <div className="gt-side"><button onClick={() => step(-60)}>{Math.floor(t / 60) - 1}</button><button onClick={() => step(-1)}>{String((t % 60 + 59) % 60).padStart(2, '0')}</button></div>
                  <div className="cur"><span>{Math.floor(t / 60)}</span><span>{String(t % 60).padStart(2, '0')}</span></div>
                  <div className="gt-side"><button onClick={() => step(60)}>{Math.floor(t / 60) + 1}</button><button onClick={() => step(1)}>{String((t % 60 + 1) % 60).padStart(2, '0')}</button></div>
                </div>
                <p className="gt-note">
                  {diff === 0 && <>{seg === 'pickup' ? L('通常の降園時間は', '평소 하원 시간은 ') : L('通常の登園時間は', '평소 등원 시간은 ')}<b>{fmt(usual)}</b>{L('からです', ' 부터예요')}</>}
                  {late && <>{L('いつもより', '평소보다 ')}<b>{dur(diff, L)}</b>{L('遅いです', ' 늦어요')}</>}
                  {seg === 'arrival' && diff < 0 && <>{L('いつもより', '평소보다 ')}<b>{dur(-diff, L)}</b>{L('早いです', ' 빨라요')}</>}
                  {early && <>{L('いつもより', '평소보다 ')}<b>{L(`${dur(-diff, L)}早`, dur(-diff, L))}</b>{L('くお迎えです', ' 일찍 데리러 가요')}</>}
                  {seg === 'pickup' && diff > 0 && <>{L('いつもより', '평소보다 ')}<b>{L(`${dur(diff, L)}遅`, dur(diff, L))}</b>{L('いです', ' 늦어요')}</>}
                </p>
              </div>
              {late && <>
                {chips(L('遅れる理由', '늦는 이유'), reasons, 'reason')}
                {chips(L('感染症で休んだ後、今日が初めての登園ですか？', '감염병으로 쉬고 오늘 처음 등원하나요?'), [['yes', 'はい', '네'], ['no', 'いいえ', '아니요']], 'infect', true)}
                {tmp?.infect === 'yes' && <div className="gt-q"><p>{L('登園書類', '등원 서류')}</p>
                  <button className="gt-file" onClick={() => setTmp((x) => ({ ...x, file: true }))}>
                    {tmp.file ? <><i><img src={`${G}ic-pdf.svg`} alt="" /></i>{L('(提出用) 健康状態所見書_ハルト.pdf', '(제출용) 건강상태 소견서_하루토.pdf')}</> : <><i><img src={`${G}ic-camera.svg`} alt="" /></i>{L('意見書または登園届の写真をアップロード', '의사 소견서나 등원 확인서 사진을 올려 주세요')}</>}
                  </button></div>}
              </>}
              {early && <>
                {chips(L('早くお迎えする理由', '일찍 데리러 가는 이유'), reasons, 'reason')}
                {tmp?.reason === 'other' && <label className="gtext"><textarea maxLength={100} value={tmp.note} placeholder={L('例) 病院に行くため早めにお迎えします', '예) 병원에 가야 해서 일찍 데리러 가요')} onChange={(e) => setTmp((x) => ({ ...x, note: e.target.value }))} /><small><em>{tmp.note.length}</em>/100</small></label>}
              </>}
              {ext && <>
                {/* KR 4449:13677: 금액 + 기본/연장 막대 */}
                <div className="gt-ext">
                  <small>{L('延長保育料の目安', '예상 연장보육료')}</small>
                  <div className="gt-ext-amt"><b>{fee.toLocaleString()}{L('円', '엔')}</b><em>{L('30分ごとに250円', '30분당 250엔')}</em></div>
                  <div className="gt-ext-bar"><i style={{ width: `${(180 / (180 + extMin)) * 100}%` }} /><i /></div>
                  <div className="gt-ext-lbl"><span>{L(`通常保育 〜${fmt(EXT_FROM)}`, `기본 보육 ~ ${fmt(EXT_FROM)}`)}</span><em>{L(`延長 ${fmt(EXT_FROM)}〜${fmt(t)}`, `연장 ${fmt(EXT_FROM)} ~ ${fmt(t)}`)}</em></div>
                </div>
                <p className="gt-ext-note">{L('園が定めた料金をもとに計算した目安です。\n実際の金額は園より請求されます。', '어린이집 요금 기준으로 계산한 예상 금액이에요.\n실제 금액은 어린이집에서 청구해요.')}</p>
              </>}
            </div>
          </div>
          <button className="gsheet-cta g16" disabled={!ok} onClick={() => { set({ time: tmp?.t ?? time, reason: tmp?.reason, infect: tmp?.infect, file: tmp?.file, note: tmp?.note }); close(); }}>
            {ext ? L('延長保育を申し込む', '연장보육 신청하기') : L('時間を変更する', '정보 등록하기')}
          </button>
        </div>
      </div>
    );
  };

  // ── 건강 정보 입력 페이지(S028/S029)
  if (hp) {
    const ch = (label, opts, key) => (
      <div className="gt-q"><p>{label}</p><div className="gt-chips">{opts.map(([ja, ko]) => <button key={ja} className={hp[key] === ja ? 'on' : ''} onClick={() => setHp((x) => ({ ...x, [key]: ja }))}>{L(ja, ko)}</button>)}</div></div>
    );
    return (
      <div className="ghp">
        <div className="ghp-scroll">
          <div className="ghp-top"><button onClick={() => setHp(null)} aria-label="back"><img src={`${G}back30.svg`} alt="" /></button></div>
          <div className="ghp-in">
            <div className="ghp-t"><h2>{L(`今日の${first}の様子を教えてください`, `오늘 ${first} 컨디션을 알려 주세요`)}</h2><p>{L('体温以外は前回の内容を読み込みました', '체온 말고는 지난번 내용을 불러왔어요')}</p></div>
            <div className="ghp-form">
              <div className="ghp-sec">
                <h3>{L('体温', '체온')}</h3>
                <div className="ghp-temp"><label><input inputMode="decimal" value={hp.temp} placeholder="36.5" onChange={(e) => setHp((x) => ({ ...x, temp: e.target.value.replace(/[^0-9.]/g, '').slice(0, 4) }))} /><span>℃</span></label><small>{L('今朝測った体温を入力してください', '오늘 아침에 잰 체온을 입력해 주세요')}</small></div>
                <div className="gs-row" onClick={() => setTp({ key: 'at', v: [toMin(hp.at) ?? 7 * 60 + 30] })}><span>{L('測った時刻', '잰 시간')}</span><b className={hp.at ? 'val' : ''}>{hp.at || L('入力する', '입력하기')}<img src={`${G}row-chev.svg`} alt="" /></b></div>
              </div>
              <div className="ghp-sec">
                <h3>{L('今日の体調', '오늘 컨디션')}</h3>
                <div className="ghp-list">
                  <div className="gs-row" onClick={() => setTp({ key: 'sleep', v: hp.sleep ? hp.sleep.split(' ~ ').map(toMin) : [21 * 60, 7 * 60] })}><span>{L('昨夜の睡眠', '어젯밤 수면')}</span><b className={hp.sleep ? 'val' : ''}>{hp.sleep || L('入力する', '입력하기')}<img src={`${G}row-chev.svg`} alt="" /></b></div>
                  {ch(L('朝ごはん', '아침 식사'), [['少なめ', '조금'], ['ふつう', '보통'], ['たくさん', '많이']], 'meal')}
                  {ch(L('排便', '배변'), [['出た', '했어요'], ['出ていない', '안 했어요']], 'poop')}
                  {ch(L('機嫌', '기분'), [['良い', '좋아요'], ['ふつう', '보통'], ['良くない', '안 좋아요']], 'mood')}
                </div>
              </div>
              <div className="ghp-sec">
                <h3>{L('今日のお願い', '오늘 요청 사항')}</h3>
                <div className="ghp-list">
                  {ch(L('お願い', '활동 요청'), [['いつも通り', '평소대로'], ['休ませてください', '쉬게 해 주세요']], 'req')}
                  <div className="gt-q"><p>{L('その他', '기타')}</p><label className="gtext"><textarea maxLength={100} value={hp.other} placeholder={L('例）少し鼻水が出ています', '예) 콧물이 조금 나요')} onChange={(e) => setHp((x) => ({ ...x, other: e.target.value }))} /><small><em>{hp.other.length}</em>/100</small></label></div>
                </div>
              </div>
            </div>
            <button className="gs-cta static" disabled={!hp.temp} onClick={() => { setHealth(hp); setHp(null); }}>{L('提出する', '컨디션 등록하기')}</button>
          </div>
        </div>
        {tp && (
          <div className="gdim" onClick={() => setTp(null)}>
            <div className="gsheet gt" role="dialog" onClick={(e) => e.stopPropagation()}>
              <img className="handle" src={`${G}handle2.svg`} alt="" />
              <div className="gt-body">
                <h2>{tp.key === 'at' ? L('体温を測った時刻', '체온을 잰 시간') : L('昨夜の睡眠', '어젯밤 수면')}</h2>
                <div className="gt-main">{tp.v.map((m, i) => (
                  <div key={i} className="gt-pick">
                    {tp.key === 'sleep' && <p className="gt-note">{i === 0 ? L('寝た時刻', '잠든 시각') : L('起きた時刻', '일어난 시각')}</p>}
                    {picker(m, (dm) => setTp((x) => ({ ...x, v: x.v.map((y, j) => (j === i ? (y + dm + 1440) % 1440 : y)) })))}
                  </div>
                ))}</div>
              </div>
              <button className="gsheet-cta g16" onClick={() => { setHp((x) => ({ ...x, [tp.key]: tp.v.map(fmt).join(' ~ ') })); setTp(null); }}>{L('入力する', '입력하기')}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const rows = calOpen ? MONTH : [MONTH[0]];
  // 하원 담당을 바꾼 날에는 사람 색 점(엄마 빨강·아빠 주황·대리인 파랑)
  const savedDots = Object.entries(saved).filter(([k, v]) => k.startsWith('pickup:') && v.escort).map(([k, v]) => { const [r, c] = posOf(k.slice(7)); return [r, c - 1, DOT_COLOR[v.escort] || 'blue']; }).filter(([r]) => calOpen || r === 0);
  const dots = [...(calOpen ? DOTS_OPEN : DOTS_SHUT).filter(([r, c]) => !savedDots.some(([r2, c2]) => r2 === r && c2 === c)), ...savedDots];
  return (
    <>
      <div className="gsh">
        <b>{first}<img src={`${G}chev-down2.svg`} alt="" /></b>
        <span className="gs-toggle"><i className={absent ? '' : 'on'} role="button" onClick={() => setAbsent(false)}>{L('出席', '출석')}</i><i className={absent ? 'on' : ''} role="button" onClick={() => setAbsent(true)}>{L('欠席', '결석')}</i></span>
      </div>
      <div className={`gs ${calOpen ? 'open' : ''}`}>
        <div className="gs-cal">
          <div className="gs-grid">
            <div className="gs-month"><img src={`${G}arrow-left.svg`} alt="" /><b>2026{L('年', '년 ')}12{L('月', '월')}</b><img src={`${G}arrow-right.svg`} alt="" /></div>
            <div className="gs-week">{(lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('').map((x) => <span key={x}>{x}</span>)}</div>
            {rows.map((r, ri) => (
              <div className="gs-days" key={ri}>{r.map(([n, k], ci) => {
                const key = dayKey(ri, ci); const on = sel.includes(key); const today = key === '3';
                const can = (k === 'w') && !(ri === 0 && ci < 4) || today;
                return (
                  <span key={ci} className={on ? 'sel' : today ? 'today' : k} onClick={can ? () => setSel((s) => (s.includes(key) ? (s.length > 1 ? s.filter((x) => x !== key) : s) : (s.length === 1 && s[0] === '3' ? [key] : [...s, key]))) : undefined}>
                    {(on || today) && <img src={`${G}${on ? 'cal-frog' : 'cal-frog-today'}.svg`} alt="" />}<em>{n}</em>
                  </span>
                );
              })}</div>
            ))}
            {dots.map(([r, c, color], i) => <i key={i} className={`gs-dot ${color}`} style={{ left: `calc((100% - 40px) * ${c + 1} / 6 + 17px)`, top: 107 + r * 48 }} />)}
          </div>
          <div className="gs-legend v1">
            <span><i className="red" />{L('ママ (美咲)', '엄마 (미사키)')}</span><span><i className="org" />{L('パパ (健太)', '아빠 (켄타)')}</span><span><i className="blue" />{L('伯母 (あおい)', '이모 (야노 아오이)')}</span>
          </div>
          <img className="gs-more" src={`${G}${calOpen ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={() => setCalOpen((v) => !v)} />
        </div>
        <div className="gs-card">
          <div className="gh-tabs">{[['arrival', '登園', '등원'], ['pickup', '降園', '하원']].map(([v, ja, ko]) => <button key={v} className={seg === v ? 'on' : ''} onClick={() => setSeg(v)}>{L(ja, ko)}</button>)}</div>
          <div className="gs-body">
            <div className="gs-head">
              <small>{headText}</small>
              <div className="gs-h2">
                <h2><em>{fmt(time).padStart(5, '0')}</em>{seg === 'pickup' ? L('降園予定', '하원 예정') : L('登園予定', '등원 예정')}</h2>
                {seg === 'arrival' && <b className={health ? 'ok' : ''}>{health ? L('入力完了', '입력 완료') : L('健康情報未入力', '건강 정보 미입력')}</b>}
              </div>
            </div>
            <div className="gs-rows">
              {seg === 'arrival' && row('thermo', L('今日の体調', '오늘 컨디션'), healthText, healthCls, () => setHp(health ? { ...health } : { temp: '', at: '', sleep: '21:00 ~ 07:00', meal: 'ふつう', poop: '出た', mood: '良い', req: 'いつも通り', other: '' }))}
              {row('person', seg === 'pickup' ? L('お迎え', '담당') : L('付き添い', '담당'), person.relation, 'on', () => { setPick(chosen); setOpen('escort'); })}
              {row('clock', seg === 'pickup' ? L('降園時間', '하원 시간') : L('登園時間', '등원 시간'), fmt(time), 'on', () => { setTmp({ t: time, reason: d.reason ?? null, infect: d.infect ?? null, file: d.file ?? false, note: d.note ?? '' }); setOpen('time'); })}
              {row('talk', L('先生への伝言', '선생님께 전할 말'), msgNow || L('なし', '없음'), msgNow ? 'on' : '', () => { setTmp({ msg: msgNow ?? '' }); setOpen('msg'); })}
            </div>
          </div>
        </div>
        {ctaHealth
          ? <button className="gs-cta" disabled>{L('健康情報を入力してください', '건강 정보를 입력해 주세요')}</button>
          : <button className="gs-cta" disabled={!changed} onClick={() => setConfirm(true)}>{L('提出する', '제출하기')}</button>}
      </div>

      {open === 'escort' && (
        <div className="gdim" onClick={close}>
          <div className="gsheet" role="dialog" onClick={(e) => e.stopPropagation()}>
            <img className="handle" src={`${G}handle.svg`} alt="" />
            <div className="gsheet-list">
              <h2>{seg === 'pickup' ? L('今日は誰がお迎えに行きますか？', '누가 데리러 가나요?') : L('今日は誰が送りますか？', '누가 데려다주나요?')}</h2>
              {people.map((a) => (
                <button key={a.id} className={`gsheet-p ${a.verified === false ? 'unv' : ''}`} onClick={() => setPick(a.id)}>
                  <img className="ph" src={a.photo} alt="" />
                  <span><b>{rel(a, lang)}{a.verified === false && <em className="gsheet-badge">{L('未認証', '미인증')}</em>}</b><small>{a.name} ({kanaOf(a, lang)})</small></span>
                  <img className="ck" src={`${G}${(pick ?? chosen) === a.id ? 'check-on' : 'check-off'}.svg`} alt="" />
                </button>
              ))}
              <div className="gsheet-add"><i><img src={`${G}plus.svg`} alt="" /></i>{L('代理人を追加', '대리인 추가')}</div>
            </div>
            <button className="gsheet-cta" onClick={() => { set({ escort: pick ?? chosen }); close(); }}>{L(`${relOf(pick ?? chosen)}に変更`, `${ro(relOf(pick ?? chosen))} 변경하기`)}</button>
          </div>
        </div>
      )}
      {open === 'time' && timeSheet()}
      {open === 'msg' && (
        <div className="gdim" onClick={close}>
          <div className="gsheet gm" role="dialog" onClick={(e) => e.stopPropagation()}>
            <img className="handle" src={`${G}handle2.svg`} alt="" />
            <div className="gm-body">
              <h2>{L('先生への伝言', '선생님께 전할 말')}</h2>
              <label className="gtext"><textarea maxLength={100} value={tmp?.msg ?? ''} placeholder={L('例）ぐっすり眠れて、今朝はとても元気です。', '예) 푹 자서 아침부터 컨디션이 좋아요.')} onChange={(e) => setTmp({ msg: e.target.value })} /><small><em>{(tmp?.msg ?? '').length}</em>/100</small></label>
            </div>
            <button className="gsheet-cta g16" disabled={!(tmp?.msg)} onClick={() => { set({ msg: tmp.msg }); close(); }}>{L('伝言を残す', '전할 말 남기기')}</button>
          </div>
        </div>
      )}
      {confirm && (
        <div className="gdim">
          <div className="gmodal" role="dialog">
            <img className="handle" src={`${G}handle2.svg`} alt="" />
            <div className="gmodal-in">
              <div className="gmodal-t"><h2>{L('変更前にご確認ください', '변경 전에 확인해 주세요')}</h2><p>{absent ? L(`${dateText} は欠席します`, `${dateText}은 결석해요`) : seg === 'pickup' ? L(`${dateText} は${person.relation}がお迎えに行きます`, `${dateText}은 ${ga(person.relation)} 데리러가요`) : L(`${dateText} は${person.relation}が送ります`, `${dateText}은 ${ga(person.relation)} 데려다줘요`)}</p></div>
              {!absent && <div className="gmodal-items">
                <div><i className="ic1"><img src={`${G}m-ic1.svg`} alt="" /></i><span><b>{L(`この日は${person.relation}に変わります`, `이날은 ${ro(person.relation)} 바뀌어요`)}</b><small>{L('代理人の設定より優先されます', '기존 대리인 설정보다 먼저 적용돼요')}</small></span></div>
                {seg === 'pickup'
                  ? <div><img className="ic2" src={`${G}m-ic2.svg`} alt="" /><span><b>{L('正門で本人確認が必要です', '정문에서 본인 확인을 꼭 해야 해요')}</b><small>{L(`確認ができないと${person.relation}は引き取りができません`, `확인하지 않으면 ${ga(person.relation)} 데려갈 수 없어요`)}</small></span></div>
                  : <div><img className="ic2" src={`${G}m-ic2.svg`} alt="" /><span><b>{L('朝に健康情報の入力が必要です', '아침에 건강 정보를 꼭 입력해야 해요')}</b><small>{L(`入力がないと${person.relation}が送ることはできません`, `입력하지 않으면 ${ga(person.relation)} 데려다줄 수 없어요`)}</small></span></div>}
              </div>}
              <button className="gmodal-cta" onClick={async () => {
                const escortChanged = seg === 'pickup' && d.escort !== undefined && d.escort !== cur;
                // 고른 날짜 모두에 일괄 적용. 오늘(3일)이 들어 있으면 실제 대리인 지정도 바꾼다
                if (escortChanged && sel.includes('3') && !(await act('change_assignment', { agentId: d.escort }))) return;
                const next = { ...saved };
                for (const k of sel) next[`${seg}:${k}`] = { ...(next[`${seg}:${k}`] || {}), escort: chosen, time, msg: msgNow, absent };
                setSaved(next);
                setConfirm(false); setDraft((x) => ({ ...x, [seg]: {} })); setAbsent(false); if (seg === 'arrival') setHealth(null);
              }}>{L('この内容で変更', '이대로 변경하기')}</button>
            </div>
            <button className="gmodal-close" onClick={() => setConfirm(false)}>{L('閉じる', '닫기')}</button>
          </div>
        </div>
      )}
    </>
  );
}
