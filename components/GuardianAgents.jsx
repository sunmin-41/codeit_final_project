'use client';
import { useEffect, useState } from 'react';
import { validateAgent } from '@/lib/domain';

// 대리인 관리(S055~S077)·신규 대리인 등록(S078~S103) — Figma 4187:17979, 4187:20888
const G = '/assets/fig/g/';
const KEYS = ['name', 'kana', 'relation', 'phone', 'birthDate', 'occupation'];
const EMPTY = { name: '', kana: '', relation: '', phone: '', birthDate: '', occupation: '' };
// Figma S055·S056 목록의 사람 구성: 보호자(자분·パパ) + 대리인(미션 대리인들 + ファミサポ 미인증)
const GUARDIANS = [
  { relation: ['自分', '나'], name: '佐藤 美咲', kana: 'さとう みさき', photo: `${G}av-me.png` },
  { relation: ['パパ', '아빠'], name: '矢野 葵', kana: 'やの あおい', photo: `${G}av-papa.png` },
];
// Figma S064(ファミサポ 상세) 값. 미션과 상관없는 사람이라 화면 안에서만 관리한다
export const FAMISAPO = { id: 'fig-famisapo', name: '矢野 結衣', kana: 'やの ゆい', relation: 'ファミサポ (提供会員)', phone: '090-8823-1046', birthDate: '1974-06-22', occupation: '主婦', photo: `${G}av-famisapo.png`, verified: false };

// 날짜: 입력은 2004/08/21, 저장은 2004-08-21
const toIso = (v) => { const m = String(v).trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : String(v).trim(); };
const toSlash = (v) => (v ? String(v).replace(/-/g, '/') : '');
// 전화번호·생년월일: 일본어(전각 숫자)·한국어 자판 어느 쪽으로 쳐도 숫자만 뽑아 형식을 맞춘다
const NUM = { phone: true, birthDate: true };
const digits = (v) => String(v ?? '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
export const numFmt = (k, v) => {
  const d = digits(v);
  if (k === 'birthDate') { const x = d.slice(0, 8); return [x.slice(0, 4), x.slice(4, 6), x.slice(6)].filter(Boolean).join('/'); }
  const x = d.slice(0, 11);
  if (x.length === 10) return `${x.slice(0, 2)}-${x.slice(2, 6)}-${x.slice(6)}`; // 03-1234-5678
  return [x.slice(0, 3), x.slice(3, 7), x.slice(7)].filter(Boolean).join('-'); // 090-1234-5678
};

// Figma S055·S063의 프로필 사진(대리인 관리 화면 안에서만 바꿔 보여 준다). 목록 순서도 Figma대로 叔母 → 祖母
const FIG_PHOTO = { 'agent-aunt': `${G}av-ag1.png`, 'agent-grandma': `${G}av-ag2.png` };
const FIG_ORDER = ['agent-aunt', 'agent-grandma'];
const rank = (a) => { const i = FIG_ORDER.indexOf(a.id); return i < 0 ? FIG_ORDER.length : i; };

export default function GuardianAgents({ state, act, L, view, setView, onScreen, extra, setExtra }) {
  const agents = [...state.agents].sort((x, y) => rank(x) - rank(y)).concat(extra || []).map((a) => (FIG_PHOTO[a.id] ? { ...a, photo: FIG_PHOTO[a.id] } : a));
  const set = (patch) => setView((v) => ({ ...v, ...patch }));
  const [menu, setMenu] = useState(false);
  const [del, setDel] = useState(false); // 삭제 확인 모달
  const isVerified = (a) => a.verified !== false;

  const LABEL = { name: L('氏名', '이름'), kana: L('ふりがな', '후리가나'), relation: L('続柄', '관계'), phone: L('電話番号', '전화번호'), birthDate: L('生年月日', '생년월일'), occupation: L('職業', '직업') };
  const ROW = { ...LABEL, phone: L('連絡先', '연락처') };
  const ERR = {
    required: L('入力してください', '입력해 주세요'), kanji: L('漢字で入力してください', '한자로 입력해 주세요'),
    kana: L('ひらがな、またはカタカナで入力してください', '히라가나 또는 가타카나로 입력해 주세요'), too_long: L('20文字以内で入力してください', '20자 이내로 입력해 주세요'),
    phone: L('正しい電話番号を入力してください', '올바른 전화번호를 입력해 주세요'), date: L('正しい日付を入力してください', '올바른 날짜를 입력해 주세요'),
    underage: L('18歳未満の方は登録できません', '18세 미만은 등록할 수 없어요'),
  };
  const STEP = {
    name: [L('代理人の名前は何ですか？', '대리인의 이름은 무엇인가요?'), L('本人確認書類と同じ漢字を入力してください', '신분증과 같은 한자로 입력해 주세요'), L('例) 山田 花子', '예) 山田 花子')],
    kana: [L('代理人の名前は何ですか？', '대리인의 이름은 무엇인가요?'), L('ひらがな, カタカナで入力してください', '히라가나, 가타카나로 입력해 주세요'), L('例) ヤマダ ハナコ', '예) ヤマダ ハナコ')],
    relation: [L('お子さんとの関係は何ですか？', '아이와의 관계는 무엇인가요?'), L('ひらがな, カタカナで入力してください', '히라가나, 가타카나로 입력해 주세요'), L('例) 叔母、祖母、ベビーシッター', '예) 이모, 할머니, 베이비시터')],
    phone: [L('電話番号は何ですか？', '전화번호는 무엇인가요?'), L('ご本人名義の番号を入力してください', '본인 명의 번호를 입력해 주세요'), L('例) 090-1234-5678', '예) 090-1234-5678')],
    birthDate: [L('代理人の生年月日はいつですか？', '대리인의 생년월일은 언제인가요?'), L('18歳以上のみ登録できます', '18세 이상만 등록할 수 있어요'), L('例) 1990/05/15', '예) 1990/05/15')],
    occupation: [L('代理人の職業は何ですか？', '대리인의 직업은 무엇인가요?'), L('緊急時の連絡確認に使います', '긴급 시 연락 확인에 써요'), L('例) 会社員', '예) 회사원')],
  };
  const EDIT = {
    name: [L('変更後の氏名を入力してください', '바꿀 이름을 입력해 주세요'), L('本人確認書類と同じ漢字を入力してください', '신분증과 같은 한자로 입력해 주세요')],
    kana: [L('変更後のふりがなを入力してください', '바꿀 후리가나를 입력해 주세요'), L('氏名の読み方を入力してください', '이름 읽는 법을 입력해 주세요')],
    relation: [L('変更後のふりがなを入力してください', '바꿀 후리가나를 입력해 주세요'), L('お子さまから見た関係を選んでください', '아이 입장에서 본 관계를 골라 주세요')], // Figma S065 그대로
    phone: [L('新しい電話番号を入力してください', '새 전화번호를 입력해 주세요'), L('ご本人名義の電話番号を入力してください', '본인 명의 전화번호를 입력해 주세요')],
    birthDate: [L('変更後の生年月日を選んでください', '바꿀 생년월일을 골라 주세요'), L('本人確認書類と同じ日付を選んでください', '신분증과 같은 날짜를 골라 주세요')],
    occupation: [L('変更後の職業を入力してください', '바꿀 직업을 입력해 주세요'), L('園に共有する職業を入力してください', '원에 공유할 직업을 입력해 주세요')],
  };
  const fmtBirth = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? L(`${m[1]}年${+m[2]}月${+m[3]}日`, `${m[1]}년 ${+m[2]}월 ${+m[3]}일`) : v; };
  const errOf = (data, k) => { if (NUM[k]) data = { ...data, [k]: numFmt(k, data[k]) }; if (!String(data[k] ?? '').trim()) return null; const e = validateAgent({ ...data, birthDate: toIso(data.birthDate) })[k]; return e || null; };

  const screen = (() => {
    const v = view;
    if (v.name === 'form') return `g-agents-form-${typeof v.step === 'number' ? KEYS[v.step] : v.step}`;
    if (v.name === 'edit') return `g-agents-edit-${v.field}`;
    return `g-agents-${v.name}`;
  })();
  useEffect(() => { onScreen?.(screen); }, [screen, onScreen]);
  useEffect(() => { // S099 얼굴 확인 → 성공(S100) 또는 실패(S101)
    if (view.name !== 'form' || view.step !== 'check') return undefined;
    const t = setTimeout(() => set({ step: state.faults?.photo ? 'ng' : 'ok' }), 2000);
    return () => clearTimeout(t);
  }, [view.name, view.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = (to) => <div className="gab"><button aria-label="back" onClick={to}><img src={`${G}back30.svg`} alt="" /></button></div>;
  const head = (title, sub) => <div className="gat"><h1>{title}</h1><p>{sub}</p></div>;
  const field = (k, value, onChange, onEnter, error, ph) => (
    <div className={`gaf on ${error ? 'err' : value ? 'val' : ''}`}>
      <span>{LABEL[k]}</span>
      <div className="in">
        {!value && ph && <i className="ph">{ph.split(' ')[0]} <b>{ph.split(' ').slice(1).join(' ')}</b></i>}
        <input key={k} value={value} aria-label={LABEL[k]} autoFocus inputMode={k === 'phone' ? 'tel' : k === 'birthDate' ? 'numeric' : undefined} {...(k === 'phone' ? { 'data-mask': '' } : {})}
          onChange={(e) => onChange(NUM[k] && !e.nativeEvent.isComposing ? numFmt(k, e.target.value) : e.target.value)}
          onCompositionEnd={NUM[k] ? (e) => onChange(numFmt(k, e.target.value)) : undefined}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            if (NUM[k]) { e.preventDefault(); const v = numFmt(k, e.target.value); onChange(v); onEnter?.(v); return; } // 숫자 칸은 변환 중이어도 바로 다음으로
            if (!e.nativeEvent.isComposing) { e.preventDefault(); onEnter?.(); }
          }} />
        {value && <button type="button" aria-label="clear" onClick={() => onChange('')}><img src={`${G}clear.svg`} alt="" /></button>}
      </div>
      <em>{error ? ERR[error] : ''}</em>
    </div>
  );
  const shown = (k, v) => (k === 'birthDate' ? toSlash(v) : v);
  const done = (k, v, onClick, slot) => (
    <div key={k} className={`gaf ${slot ? 'slot' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      <span>{LABEL[k]}</span><div className="in"><b {...(k === 'phone' ? { 'data-mask-text': '' } : {})}>{shown(k, v)}</b></div>{slot && <em />}
    </div>
  );
  const card = (a, badge, onRow, qr = 'qr-base') => (
    <div className="gac">
      <div className="gac-qr">
        <div className="qr"><img src={`${G}${qr}.png`} alt="" /><img className={`ph ${a.photo.endsWith('reg-photo.png') ? 'r' : ''}`} src={a.photo} alt="" /><img className="pl" src={`${G}qr-plus.svg`} alt="" /></div>
        {badge}
      </div>
      <h3>{L('情報', '정보')}</h3>
      <div className="gac-rows" data-mask-text-group="">
        {KEYS.map((k) => (
          <div key={k} onClick={onRow ? () => onRow(k) : undefined} role={onRow ? 'button' : undefined}>
            <span>{ROW[k]}</span><b><em {...(k === 'phone' ? { 'data-mask-text': '' } : {})}>{k === 'birthDate' ? fmtBirth(a[k]) : a[k]}</em><img src={`${G}row-chev.svg`} alt="" /></b>
          </div>
        ))}
      </div>
    </div>
  );
  const prep = (items) => (
    <div className="gap">
      <b>{L('事前に準備しておきましょう', '미리 준비해 두세요')}</b>
      {items.map(([ic, t, s]) => <div key={t} className="gas"><i><img src={`${G}${ic}`} alt="" /></i><p><b>{t}</b><small>{s}</small></p></div>)}
    </div>
  );

  // ─── 등록 흐름 ───
  if (view.name === 'form') {
    const d = view.data; const step = view.step;
    if (step === 'intro') {
      return (
        <div className="ga">
          {back(() => setView({ name: 'list' }))}
          {head(L('新しい代理人を登録しますね', '새 대리인을 등록할게요'), L('いくつかの情報を入力して、\nこの流れで登録していきますね', '몇 가지 정보를 입력해서\n이 순서로 등록할게요'))}
          <div className="ga-intro">
            {[['st-info.svg', L('基本情報の入力', '기본 정보 입력'), L('名前や連絡先などを入力します', '이름과 연락처 등을 입력해요')], ['st-photo.svg', L('顔写真の登録', '얼굴 사진 등록'), L('正門で顔を照合します', '정문에서 얼굴을 대조해요')], ['st-qr.svg', L('QRコードの送信', 'QR 코드 전송'), L('代理人のスマホに送ります', '대리인 스마트폰으로 보내요')]].map(([ic, t, s]) => <div key={t} className="gas"><i><img src={`${G}${ic}`} alt="" /></i><p><b>{t}</b><small>{s}</small></p></div>)}
            {prep([['pr-face.svg', L('代理人の顔写真', '대리인의 얼굴 사진'), L('今撮ってもOK', '지금 찍어도 돼요')], ['pr-ok.svg', L('代理人の同意をもらう', '대리인의 동의 받기'), L('園への情報共有のためです', '원에 정보를 공유하기 위해서예요')]])}
          </div>
          <button className="ga-cta" onClick={() => set({ step: 0 })}>{L('はじめる', '시작하기')}</button>
        </div>
      );
    }
    if (typeof step === 'number') {
      const k = KEYS[step]; const err = errOf(d, k);
      const next = (typed) => {
        const val = typeof typed === 'string' ? typed : NUM[k] ? numFmt(k, d[k]) : d[k];
        if (!String(val).trim() || errOf({ ...d, [k]: val }, k)) { set({ data: { ...d, [k]: val } }); return; }
        const data = k === 'birthDate' ? { ...d, birthDate: toSlash(toIso(val)) } : { ...d, [k]: val };
        set({ data, step: view.from || (step < KEYS.length - 1 ? step + 1 : 'review'), from: undefined });
      };
      return (
        <div className="ga">
          {back(() => set(view.from ? { step: view.from, from: undefined } : { step: step === 0 ? 'intro' : step - 1 }))}
          {head(STEP[k][0], STEP[k][1])}
          <form className="ga-fields" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
            {field(k, d[k], (v) => set({ data: { ...d, [k]: v } }), next, err, STEP[k][2])}
            {!view.from && KEYS.slice(0, step).reverse().map((p) => done(p, d[p], undefined, true))}
          </form>
        </div>
      );
    }
    if (step === 'review') {
      return (
        <div className="ga">
          {back(() => set({ step: KEYS.length - 1 }))}
          {head(L('入力内容で合っていますか？', '입력한 내용이 맞나요?'), L('項目をタップして修正できます', '항목을 누르면 고칠 수 있어요'))}
          <div className="ga-fields rv">{[...KEYS].reverse().map((p) => done(p, d[p], () => set({ step: KEYS.indexOf(p), from: 'review' }), true))}</div>
          <div className="ga-bar" />
          <button className="ga-cta rv" onClick={() => set({ step: 'photo' })}>{L('はじめる', '시작하기')}</button>
        </div>
      );
    }
    if (step === 'photo') {
      return (
        <div className="ga">
          {back(() => set({ step: 'review' }))}
          {head(L('代理人の顔写真を登録しますね', '대리인의 얼굴 사진을 등록할게요'), L('正門での本人確認に使います', '정문에서 본인 확인에 써요'))}
          <div className="ga-photo">
            <div className="good"><div><img src={`${G}ph-good.jpg`} alt="" /></div><p>{L('明るい場所で正面を向いて撮ります', '밝은 곳에서 정면을 보고 찍어요')}</p></div>
            <div className="bad"><b>{L('こんな写真は使えません', '이런 사진은 쓸 수 없어요')}</b>
              <div>{[['ph-bad1.jpg', L('顔を出して撮ります', '얼굴을 드러내고 찍어요')], ['ph-bad2.jpg', L('2人以上はNGです', '2명 이상은 안 돼요')], ['ph-bad3.jpg', L('正面以外はNGです', '정면이 아니면 안 돼요')]].map(([src, t]) => <div key={src}><div className="im"><img src={`${G}${src}`} alt="" /><i /></div><img className="x" src={`${G}ph-x.svg`} alt="" /><p>{t}</p></div>)}</div>
            </div>
          </div>
          <div className="ga-cta2"><button className="sub" onClick={() => set({ step: 'check' })}>{L('アルバムから選ぶ', '앨범에서 고르기')}</button><button onClick={() => set({ step: 'check' })}>{L('写真を撮る', '사진 찍기')}</button></div>
        </div>
      );
    }
    if (step === 'check') {
      return (
        <div className="ga">
          <div className="ga-check"><div className="ring"><img className="bg" src={`${G}ring-bg.svg`} alt="" /><div className="ph"><img src={`${G}face.png`} alt="" /></div><img className="arc" src={`${G}ring-arc.svg`} alt="" /></div>
            <div className="ga-msg"><h2>{L('顔を確認しています', '얼굴을 확인하고 있어요')}</h2><p>{L('少々お待ちください', '잠시만 기다려 주세요')}</p></div></div>
        </div>
      );
    }
    if (step === 'ok' || step === 'ng') {
      const ok = step === 'ok';
      return (
        <div className="ga">
          <div className="ga-res"><img src={`${G}${ok ? 'face.png' : 'face-ng.png'}`} alt="" /></div>
          <img className={`ga-badge ${ok ? 'ok' : 'ng'}`} src={`${G}${ok ? 'ph-ok.svg' : 'ph-ng.svg'}`} alt="" />
          <div className="ga-msg r"><h2>{ok ? L('顔がよく見えます', '얼굴이 잘 보여요') : L('顔がよく見えません', '얼굴이 잘 보이지 않아요')}</h2><p>{ok ? L('この写真で正門の本人確認を行います', '이 사진으로 정문에서 본인 확인을 해요') : L('顔が隠れてよく見えませんでした', '얼굴이 가려져 잘 보이지 않았어요')}</p></div>
          <div className="ga-cta3">
            <button onClick={() => set({ step: ok ? 'confirm' : 'photo' })}>{ok ? L('この写真で登録する', '이 사진으로 등록하기') : L('えらびなおす', '다시 고르기')}</button>
            <button className="tx" onClick={() => set({ step: 'photo' })}>{L('別の写真を選ぶ', '다른 사진 고르기')}</button>
          </div>
        </div>
      );
    }
    if (step === 'confirm') {
      const a = { ...d, birthDate: toIso(d.birthDate), photo: `${G}reg-photo.png` };
      return (
        <div className="ga gray">
          {back(() => set({ step: 'ok' }))}
          {head(L('この内容で登録しますか？', '이 내용으로 등록할까요?'), L('修正する項目をタップしてください', '고칠 항목을 눌러 주세요'))}
          <div className="ga-card c">{card(a, <span className="gab-badge wait">{L('登録待ち', '등록 대기')}</span>, (k) => set({ step: KEYS.indexOf(k), from: 'confirm' }), 'qr-light')}</div>
          <button className="ga-cta rv" onClick={async () => { if (await act('register_agent', { ...a, photo: 'ok' })) setView({ name: 'done' }); }}>{L('はじめる', '시작하기')}</button>
        </div>
      );
    }
  }

  if (view.name === 'done') {
    return (
      <div className="ga">
        <div className="ga-done">
          <div className="fr"><img src={`${G}frog-done.png`} alt="" /></div>
          <div className="ga-msg"><h2>{L('代理人の登録が完了しました', '대리인 등록이 완료됐어요')}</h2><p>{L('代理人にQRコードを送りました。\n以下の2点も必ずお伝えください', '대리인에게 QR 코드를 보냈어요.\n아래 2가지도 꼭 전해 주세요')}</p></div>
          {prep([['pr-card.svg', L('マイナンバーカードを持参します', '마이넘버 카드를 지참해요'), L('カードを使って正門で本人確認を行います', '카드로 정문에서 본인 확인을 해요')], ['pr-phone.svg', L('初回は電話番号で認証します', '처음에는 전화번호로 인증해요'), L('代理人ご本人の携帯番号で認証します', '대리인 본인의 휴대폰 번호로 인증해요')]])}
        </div>
        <button className="ga-cta" onClick={() => setView({ name: 'list' })}>{L('確認しました', '확인했어요')}</button>
      </div>
    );
  }

  // ─── 상세·수정 ───
  if (view.name === 'detail' || view.name === 'edit') {
    const a = agents.find((x) => x.id === view.id);
    if (!a) return null;
    if (view.name === 'edit') {
      const k = view.field; const v = NUM[k] && view.value !== a[k] && view.value !== toSlash(a[k]) ? numFmt(k, view.value) : view.value;
      const data = { ...a, [k]: v };
      const err = errOf(data, k);
      const changed = (k === 'birthDate' ? toIso(v) : v.trim()) !== a[k];
      const ok = changed && String(v).trim() && !err;
      const save = async () => { if (!ok) return; if (a.id === extra?.id) { setExtra((x) => ({ ...x, [k]: k === 'birthDate' ? toIso(v) : v.trim() })); setView({ name: 'detail', id: a.id }); return; } if (await act('update_agent', { id: a.id, [k]: k === 'birthDate' ? toIso(v) : v.trim() })) setView({ name: 'detail', id: a.id }); };
      return (
        <div className="ga">
          {back(() => setView({ name: 'detail', id: a.id }))}
          {head(EDIT[k][0], EDIT[k][1])}
          <form className="ga-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>{field(k, v, (x) => set({ value: x }), save, err)}</form>
          <button className={`ga-cta ${k === 'birthDate' ? '' : 'kb'}`} disabled={!ok} onClick={save}>{L('変更する', '변경하기')}</button>
        </div>
      );
    }
    return (
      <div className="ga gray">
        <div className="gab"><button aria-label="back" onClick={() => setView({ name: 'list' })}><img src={`${G}back30.svg`} alt="" /></button><img className="mb" src={`${G}meatball.svg`} alt="" onClick={() => setMenu(true)} /></div>
        <div className="ga-card">{card(a, isVerified(a) ? <span className="gab-badge ok">{L('本人確認済み', '본인 확인 완료')}</span> : <span className="gab-badge ng">{L('本人確認未完了', '본인 확인 미완료')}</span>,
          (k) => setView({ name: 'edit', id: a.id, field: k, value: k === 'birthDate' ? toSlash(a[k]) : a[k] }), isVerified(a) ? 'qr-dark' : 'qr-base')}</div>
        {menu && (
          <div className="gy-menu-dim" onClick={() => setMenu(false)}>
            <div className="gy-menu ga-menu" onClick={(e) => e.stopPropagation()}>
              <span>{L('編集', '편집')}</span><button>{L('情報を編集', '정보 수정')}</button><button>{L('QRを再発行', 'QR 재발급')}</button><button className="red" onClick={() => { setMenu(false); setDel(true); }}>{L('代理人を削除', '대리인 삭제')}</button>
            </div>
          </div>
        )}
        {del && (
          <div className="gdim" onClick={() => setDel(false)}>
            <div className="gmodal ga-del" role="dialog" onClick={(e) => e.stopPropagation()}>
              <img className="handle" src={`${G}handle2.svg`} alt="" />
              <div className="gmodal-in">
                <div className="gmodal-t"><h2>{L('代理人を削除しますか？', '대리인을 삭제할까요?')}</h2><p>{L(`${a.relation.split(' (')[0]}（${a.name}）のQRコードは使えなくなり、お迎えもできなくなります`, `${a.relation.split(' (')[0]}(${a.name})의 QR 코드를 더 쓸 수 없고 데리러 갈 수도 없어요`)}</p></div>
                <button className="gmodal-cta red" onClick={async () => {
                  if (a.id === extra?.id) setExtra(null); else if (!(await act('remove_agent', { id: a.id }))) return;
                  setDel(false); setView({ name: 'list' });
                }}>{L('削除する', '삭제하기')}</button>
              </div>
              <button className="gmodal-close" onClick={() => setDel(false)}>{L('キャンセル', '취소')}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─── 목록(S055·S056) ───
  const total = GUARDIANS.length + agents.length;
  const pending = agents.filter((x) => !isVerified(x)).length;
  const verified = total - pending;
  return (
    <>
      <div className="gah"><b>{state.children[0].kana.split(' ')[1]}<img src={`${G}chev-down2.svg`} alt="" /></b></div>
      <div className="gal" data-scroll>
        <section className="gal-top">
          <div className="gal-stat">
            <div><b>{total}</b><small>{L('登録した代理人', '등록한 대리인')}</small></div><i />
            <div><b>{verified}</b><small>{L('認証済み', '인증 완료')}</small></div><i />
            <div><b>{pending}</b><small>{L('認証前', '인증 전')}</small></div>
          </div>
          {pending > 0 && <div className="gal-warn"><p><b>{L('認証されていない', '인증되지 않은')}</b>{L('代理人がいます', ' 대리인이 있어요')}</p><img src={`${G}row-chev.svg`} alt="" /></div>}
        </section>
        <section className="gal-list">
          <h2>{L('代理人一覧', '대리인 목록')}</h2>
          <div className="grp"><small>{L('保護者', '보호자')}</small>
            {GUARDIANS.map((g) => <div key={g.name} className="gal-row"><img className="av" src={g.photo} alt="" /><p><b>{L(...g.relation)}</b><small>{g.name} ({g.kana})</small></p><img src={`${G}row-chev.svg`} alt="" /></div>)}
          </div>
          <div className="grp"><small>{L('代理人', '대리인')}</small>
            {agents.map((a) => (
              <div className="gal-row" key={a.id} role="button" onClick={() => setView({ name: 'detail', id: a.id })}>
                <img className="av" src={a.photo} alt="" /><p><b>{a.relation.split(' (')[0]}{!isVerified(a) && <em>{L('未認証', '미인증')}</em>}</b><small>{a.name} ({a.kana})</small></p><img src={`${G}row-chev.svg`} alt="" />
              </div>
            ))}
          </div>
          <button className="gal-add" onClick={() => setView({ name: 'form', step: 'intro', data: { ...EMPTY } })}><i><img src={`${G}ag-plus.svg`} alt="" /></i>{L('代理人を追加', '대리인 추가')}</button>
        </section>
      </div>
    </>
  );
}
