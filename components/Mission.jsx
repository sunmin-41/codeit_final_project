'use client';
// 참가자용 미션지: 한 번에 미션 하나만 보여 주고, 마치면 다음 미션을 띄운다.
// 화면 안(Stage)에 그려 녹화 재생에도 보이게 하되, data-tool 로 터치 지표에서는 뺀다.
import { useEffect, useRef, useState } from 'react';
import { useLang } from './Lang';
import texts from '@/lib/texts.json';

const CELEBRATE_MS = 2200; // '미션 완료!'를 보여 주는 시간
const TRANSITION_MS = 1800; // 진행자가 넘겼을 때 안내를 보여 주는 시간

export default function Mission({ role, mission, onNext }) {
  const { lang } = useLang();
  const t = (k, vars = {}) => Object.entries(vars).reduce((s, [n, v]) => s.replace(`{${n}}`, v), texts[lang][`mission.${k}`] || texts.ja[`mission.${k}`]);
  const { index, total, finished, complete, selfReport } = mission;
  const pos = `${index}:${finished}`;
  const [collapsed, setCollapsed] = useState(false);
  const [notice, setNotice] = useState(null); // 'done' | 'next'
  const [retry, setRetry] = useState(0);
  const sent = useRef(null); // 이 위치에서 넘기기를 이미 요청했는지
  const shown = useRef(pos);

  // 미션이 바뀌면 새 미션을 펼쳐서 보여 준다. 참가자가 넘긴 게 아니면(진행자 조작) 중립 안내를 잠깐 띄운다.
  useEffect(() => {
    if (shown.current === pos) return undefined;
    const byMe = sent.current === shown.current;
    shown.current = pos; setCollapsed(false);
    if (byMe) { setNotice(null); return undefined; }
    setNotice('next');
    const id = setTimeout(() => setNotice(null), TRANSITION_MS);
    return () => clearTimeout(id);
  }, [pos]);

  const advance = async (via) => {
    if (sent.current === pos) return;
    sent.current = pos;
    if (!(await onNext(via))) { sent.current = null; setNotice(null); setTimeout(() => setRetry((n) => n + 1), 1500); } // 실패하면 잠시 뒤 다시
  };

  // 화면 상태로 완료가 확인되면 축하를 보여 준 뒤 다음 미션으로 넘긴다.
  useEffect(() => {
    if (!complete || sent.current === pos) return undefined;
    setNotice('done');
    const id = setTimeout(() => { advance('auto'); }, CELEBRATE_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, pos, retry]);

  const label = t('label', { current: index + 1, total });
  let body;
  if (notice) {
    body = <div className="mission-card celebrate" role="status"><div className="mission-frog" aria-hidden="true">🐸</div><p className="mission-done-text">{t(notice === 'done' ? 'completed' : 'transitionNext')}</p></div>;
  } else if (collapsed) {
    body = <button type="button" className="mission-pill" onClick={() => setCollapsed(false)}>🐸 {finished ? t('allDoneTitle') : label} · {t('show')}</button>;
  } else if (finished) {
    body = (
      <div className="mission-card" role="status">
        <div className="mission-head"><span className="mission-label">🐸 {t('allDoneTitle')}</span><button type="button" className="mission-toggle" onClick={() => setCollapsed(true)}>{t('hide')}</button></div>
        <p className="mission-body">{t('allDoneBody')}</p>
      </div>
    );
  } else {
    body = (
      <div className="mission-card" role="note" aria-label={label}>
        <div className="mission-head">
          <span className="mission-label">🐸 {label}</span>
          <span className="mission-dots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i < index ? 'done' : i === index ? 'now' : ''} />)}</span>
          <button type="button" className="mission-toggle" onClick={() => setCollapsed(true)}>{t('hide')}</button>
        </div>
        <p className="mission-body">{t(`${role}${index + 1}`)}</p>
        {selfReport && <button type="button" className="mission-done-btn" onClick={() => advance('self')}>{t('doneButton')}</button>}
      </div>
    );
  }
  return <div className={`mission mission-${role}`} data-tool>{body}</div>;
}
