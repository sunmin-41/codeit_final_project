import './globals.css';
import { LangProvider } from '@/components/Lang';

export const metadata = { title: 'ブジカエル', description: '보육원 대리 하원 인계 서비스 UT' };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" precedence="default" /></head>
      <body><LangProvider>{children}</LangProvider></body>
    </html>
  );
}
