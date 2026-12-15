'use client';
// 진행자가 보낸 메시지. 화면(Stage) 밖 옆 패널에 보여 디자인을 가리지 않는다.
import { useEffect, useRef, useState } from 'react';
import { useLang } from './Lang';

const FRESH_MS = 6000; // 새 메시지를 강조하는 시간

export default function Chat({ messages }) {
  const { L } = useLang();
  const list = useRef(null);
  const lastId = messages.at(-1)?.id;
  const [fresh, setFresh] = useState(null);
  const seen = useRef(lastId); // 처음 열었을 때 있던 메시지는 강조하지 않는다

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
    if (lastId === undefined || lastId === seen.current) return undefined;
    seen.current = lastId; setFresh(lastId);
    const id = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(id);
  }, [lastId]);

  const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <section className="chat" aria-live="polite" aria-label={L('進行役からのメッセージ', '진행자 메시지')}>
      <h2>💬 {L('進行役からのメッセージ', '진행자 메시지')}</h2>
      <div className="chat-list" ref={list}>
        {messages.map((m) => (
          <p key={m.id} className={`${m.kind === 'hint' ? 'hint-msg' : ''} ${m.id === fresh ? 'fresh' : ''}`}>
            {m.kind === 'hint' && <b className="chat-badge">💡 {L('ヒント', '힌트')}</b>}
            <span>{m.text}</span><time>{time(m.at)}</time>
          </p>
        ))}
      </div>
    </section>
  );
}
