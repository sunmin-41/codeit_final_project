'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/components/api';
import { LangSwitch, useLang } from '@/components/Lang';
import { Stage } from '@/components/Stage';
import { useRecorder } from '@/components/useRecorder';
import GuardianApp from '@/components/GuardianApp';
import KioskApp from '@/components/KioskApp';
import TeacherApp from '@/components/TeacherApp';
import Mission from '@/components/Mission';
import Chat from '@/components/Chat';

const ROLES = { guardian: [GuardianApp, 402, 874], kiosk: [KioskApp, 1080, 1920], teacher: [TeacherApp, 1210, 834] };

export default function ParticipantPage() {
  const { L } = useLang();
  const [me, setMe] = useState(null);
  const [gone, setGone] = useState(false);
  const [toast, setToast] = useState('');
  const stage = useRef(null);
  const load = useCallback(async () => {
    try {
      // 지금 보는 화면 이름을 함께 보내 힌트가 어느 화면에서 나갔는지 남긴다(화면 내용은 보내지 않음)
      const screen = stage.current?.querySelector('[data-screen]')?.dataset.screen || '';
      const d = await api(`/api/me?screen=${encodeURIComponent(screen)}`);
      if (!d.briefed) location.replace('/briefing'); else { setMe(d); setGone(false); }
    } catch (e) { if (e.status === 401) { setGone(true); setMe(null); } }
  }, []);
  useEffect(() => {
    load();
    const poll = setInterval(load, 1500); // 관리자·다른 역할의 동작 반영
    return () => clearInterval(poll);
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
  // 미션 넘기기는 실패해도 알림을 띄우지 않는다(진행자가 넘길 수 있고, 카드가 다시 시도한다).
  const next = async (via) => {
    try { await api('/api/me/action', { method: 'POST', data: { type: 'mission_next', payload: { via } } }); await load(); return true; }
    catch { await load(); return false; }
  };
  return (
    <>
      {/* 왼쪽 패널: 미션지 · 진행자 메시지 · 언어. 화면(디자인)은 나머지 공간에 맞춰 줄여 가리지 않는다 */}
      {/* 휴대폰에서는 화면 안에 접을 수 있는 카드로 뜨고, 새 미션·새 메시지가 오면 다시 펼쳐진다 */}
      <Stage ref={stage} w={w} h={h} sideKey={`${me.state.mission.index}:${me.state.mission.finished}:${me.messages?.at(-1)?.id ?? ''}`} side={(
        <>
          <Mission role={me.role} mission={me.state.mission} onNext={next} />
          {me.messages?.length > 0 && <Chat messages={me.messages} />}
          {/* 키오스크 언어는 메인 화면의 국기 버튼으로만 바꾼다 */}
          {me.role !== 'kiosk' && <LangSwitch className="side-lang" />}
        </>
      )}>
        <App key={me.task} state={me.state} act={act} />
        {toast && <div className="toast" role="alert">{toast}</div>}
      </Stage>
    </>
  );
}
