'use client';
import { useEffect, useState } from 'react';
import texts from '@/lib/texts.json';
import { TASKS } from '@/lib/domain';
import { useLang } from './Lang';

export default function MissionCard({ role, task }) {
  const { lang, L } = useLang();
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(true), [task]);
  const i = TASKS[role].indexOf(task);
  return (
    <div className={`mission m-${role} ${open ? '' : 'closed'}`} data-tool>
      {open ? (
        <>
          <div className="mission-head"><b>🐸 {L('ミッション', '미션')} {i + 1} / {TASKS[role].length}</b><button type="button" onClick={() => setOpen(false)}>{L('閉じる', '닫기')}</button></div>
          <p>{texts[lang][`mission.${role}${i + 1}`]}</p>
        </>
      ) : <button type="button" className="mission-open" onClick={() => setOpen(true)}>🐸 {L('ミッションを見る', '미션 보기')}</button>}
    </div>
  );
}
