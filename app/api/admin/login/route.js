import { cookies } from 'next/headers';
import { checkPassword, adminToken, cookieOpts, body, json, fail, guard } from '@/lib/server';

let failures = [];
export const POST = guard(async (req) => {
  failures = failures.filter((t) => Date.now() - t < 60_000);
  if (failures.length >= 10) return fail(429, 'too_many');
  const r = checkPassword((await body(req, 2000)).password);
  if (r === 'unset') return fail(503, 'password_unset');
  if (r !== 'ok') { failures.push(Date.now()); return fail(401, 'wrong_password'); }
  (await cookies()).set('ut_admin', adminToken(), cookieOpts({ sameSite: 'strict', maxAge: 43200 }));
  return json({ ok: true });
});
export async function DELETE() {
  (await cookies()).delete('ut_admin');
  return json({ ok: true });
}
