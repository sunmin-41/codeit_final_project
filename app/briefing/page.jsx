'use client';
import { useState } from 'react';
import { LangSwitch, useLang } from '@/components/Lang';
import { api } from '@/components/api';
import texts from '@/lib/texts.json';

export default function Briefing() {
  const { lang, L } = useLang();
  const [ok, setOk] = useState(false);
  const [record, setRecord] = useState(false);
  const [error, setError] = useState('');
  const t = (k) => texts[lang][`briefing.${k}`];
  const items = [
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => [t(`s${n}Title`), t(`s${n}Body`)]),
    [L('録音・録画について', '녹음·녹화에 대해'), L('調査のために録音・録画を行うことに同意をいただきます。調査の目的だけに使い、外部には公開しません。', '조사를 위해 녹음·녹화에 대한 동의를 받습니다. 조사 목적으로만 쓰며 외부에 공개하지 않습니다.')],
    [L('画面の記録について', '화면 기록에 대해'), L('同意した場合、進行役が画面をリアルタイムで一緒に見て、画面とタッチした場所が自動で記録されます。記録は1か月後に削除します。同意しなくてもテストは同じように進みます。', '동의하면 진행자가 화면을 실시간으로 함께 보고, 화면과 터치 위치가 자동으로 기록됩니다. 기록은 1달 뒤 삭제합니다. 동의하지 않아도 테스트는 똑같이 진행됩니다.')],
    [L('ミッションカード', '미션 카드'), L('画面の下のカードで、やることを確認できます。閉じても、もう一度開けます。', '화면 아래 카드에서 과업을 확인합니다. 접었다가 다시 펼 수 있습니다.')],
  ];
  const start = async () => {
    try { await api('/api/me/consent', { method: 'POST', data: { understood: true, record } }); location.assign('/app'); }
    catch { setError(L('開始できません。進行役にお知らせください。', '시작할 수 없습니다. 진행자에게 알려 주세요.')); }
  };
  return (
    <main className="doc">
      <LangSwitch className="right" />
      <p className="kicker">{t('kicker')}</p><h1>{t('title')}</h1><p>{t('lead')}</p>
      {items.map(([title, text], i) => <section className="card brief" key={title}><span>{i + 1}</span><div><h2>{title}</h2><p>{text}</p></div></section>)}
      <label className="card consent"><input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /><b>{L('（任意）画面の記録に同意します', '(선택) 화면 기록에 동의합니다')}</b></label>
      <label className="card consent"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><b>{t('consent')}</b></label>
      {error && <p className="error">{error}</p>}
      <button className="btn block" disabled={!ok} onClick={start}>{t('start')}</button>
      {!ok && <p className="muted">{t('readFirst')}</p>}
    </main>
  );
}
