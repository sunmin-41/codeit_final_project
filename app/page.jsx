'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LangSwitch, useLang } from '@/components/Lang';

export default function Home() {
  const { L } = useLang();
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(location.search.includes('error=link')), []);
  return (
    <main className="doc">
      <LangSwitch className="right" />
      <h1>ブジカエル</h1>
      {bad && <p className="error">{L('このリンクは使えません。進行役に新しいリンクをもらってください。', '사용할 수 없는 링크입니다. 진행자에게 새 링크를 받아 주세요.')}</p>}
      <p>{L('参加者の方は、進行役から届いたリンクを開いてください。', '참가자는 진행자에게 받은 링크로 접속해 주세요.')}</p>
      <Link className="btn" href="/admin">{L('UT管理者', 'UT 관리자')}</Link>
    </main>
  );
}
