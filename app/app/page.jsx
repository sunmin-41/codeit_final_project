'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Stage } from '@/components/Stage';
import { useRecorder } from '@/components/useRecorder';
import MissionCard from '@/components/MissionCard';
import GuardianApp from '@/components/GuardianApp';
import KioskApp from '@/components/KioskApp';
import TeacherApp from '@/components/TeacherApp';

const ROLES = { guardian: [GuardianApp, 402, 874], kiosk: [KioskApp, 1080, 1920], teacher: [TeacherApp, 1210, 834] };

export default function ParticipantPage() {
  const { L } = useLang();
  const [me, setMe] = useState(null);
  const [gone, setGone] = useState(false);
  const [toast, setToast] = useState('');
  const stage = useRef(null);
  const load = useCallback(async () => {
    try {
      const d = await api('/api/me');
      if (!d.briefed) location.replace('/briefing'); else { setMe(d); setGone(false); }
    } catch (e) { if (e.status === 401) { setGone(true); setMe(null); } }
  }, []);
  useEffect(() => {
    load();
    const es = new EventSource('/api/events');
    es.onmessage = load;
    const poll = setInterval(load, 3000);
    return () => { es.close(); clearInterval(poll); };
  }, [load]);
  const recording = !!me?.recording;
  useRecorder(stage, recording);

  if (gone) return <main className="doc"><p>{L('このセッションは終了しました。', '이 세션은 종료되었습니다.')}</p></main>;
  if (!me) return <main className="doc"><p>…</p></main>;
  const [App, w, h] = ROLES[me.role];
  const act = async (type, payload) => {
    try { await api('/api/me/action', { method: 'POST', data: { type, payload } }); await load(); return true; }
    catch (e) { setToast(L('この操作はできませんでした', '이 동작은 할 수 없어요') + ` (${e.code})`); setTimeout(() => setToast(''), 3000); await load(); return false; }
  };
  return (
    <>
      <Stage ref={stage} w={w} h={h}>
        <App key={me.task} state={me.state} act={act} />
        {me.running && <MissionCard role={me.role} task={me.task} />}
        {recording && <div className={`rec rec-${me.role}`} data-tool>● {L('記録中', '기록 중')}</div>}
        {toast && <div className="toast" role="alert">{toast}</div>}
      </Stage>
      <LangSwitch className={`float ${me.role}`} />
    </>
  );
}
