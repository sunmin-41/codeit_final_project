import { cookies } from 'next/headers';
import { db, cookieOpts, guard } from '@/lib/server';

export const GET = guard(async (req) => {
  const token = new URL(req.url).searchParams.get('token') || '';
  const s = token ? await (await db()).byToken(token) : null;
  const to = (path) => new Response(null, { status: 303, headers: { Location: path } });
  if (!s || s.status !== 'active') return to('/?error=link');
  (await cookies()).set('ut_participant', token, cookieOpts({ sameSite: 'lax', maxAge: 86400 }));
  return to(s.briefed ? '/app' : '/briefing');
});
