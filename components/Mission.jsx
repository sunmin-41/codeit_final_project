'use client';
// 참가자용 미션지: 한 번에 미션 하나만 보여 준다. 완료 조건을 채우면 서버가 바로 다음 미션으로 넘기고,
// 여기서는 넘어간 순간 짧은 안내(완료 / 진행자가 넘김)를 위에 띄운 채 새 미션을 바로 보여 준다.
// 화면(Stage) 밖 패널에 그려 디자인을 가리지 않는다.
import { useEffect, useRef, useState } from 'react';
import { useLang } from './Lang';
import texts from '@/lib/texts.json';

const NOTICE_MS = 2500;

export default function Mission({ role, mission }) {
  const { lang } = useLang();
  const t = (k, vars = {}) => Object.entries(vars).reduce((s, [n, v]) => s.replace(`{${n}}`, v), texts[lang][`mission.${k}`] || texts.ja[`mission.${k}`]);
  const { index, total, finished, prevVia } = mission;
  const pos = `${index}:${finished}`;
  const [notice, setNotice] = useState(null); // 'done' | 'next'
  const shown = useRef(pos);

  useEffect(() => {
    if (shown.current === pos) return undefined;
    shown.current = pos;
    // 조건 충족(auto)이면 '미션 완료!', 진행자가 넘겼으면 중립 안내('실패'는 보이지 않는다)
    setNotice(prevVia === 'auto' || prevVia === 'admin_success' ? 'done' : 'next'); // 진행자가 성공 처리한 것도 '미션 완료!'
    const id = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(id);
  }, [pos, prevVia]);

  const label = t('label', { current: index + 1, total });
  return (
    <div className="mission">
      {notice && <div className="mission-notice" role="status">🐸 {t(notice === 'done' ? 'completed' : 'transitionNext')}</div>}
      {finished ? (
        <div className="mission-card" role="status">
          <div className="mission-head"><span className="mission-label">🐸 {t('allDoneTitle')}</span></div>
          <p className="mission-body">{t('allDoneBody')}</p>
        </div>
      ) : (
        <div className={`mission-card ${notice ? 'is-new' : ''}`} role="note" aria-label={label}>
          <div className="mission-head">
            <span className="mission-label">🐸 {label}</span>
            <span className="mission-dots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i < index ? 'done' : i === index ? 'now' : ''} />)}</span>
          </div>
          <p className="mission-body">{t(`${role}${index + 1}`)}</p>
        </div>
      )}
    </div>
  );
}
