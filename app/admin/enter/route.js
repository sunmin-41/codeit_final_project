// 관리자 전용 링크: /admin/enter?key=ADMIN_KEY → 쿠키를 심고 /admin 으로 보낸다.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { checkAdminKey, adminToken, cookieOpts, ADMIN_DAYS } from '@/lib/server';

export async function GET(req) {
  if (checkAdminKey(new URL(req.url).searchParams.get('key'))) {
    (await cookies()).set('ut_admin', adminToken(), cookieOpts({ sameSite: 'lax', maxAge: ADMIN_DAYS * 86400 }));
  }
  redirect('/admin');
}
