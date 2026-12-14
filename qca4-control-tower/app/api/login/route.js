import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { q } from '../../../lib/db';
import { ensureSchema } from '../../../lib/schema';
import { signSession, SESSION_COOKIE, sessionCookieOptions } from '../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    await ensureSchema();
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) {
      return NextResponse.json({ error: 'البريد وكلمة المرور مطلوبان' }, { status: 400 });
    }
    const r = await q('select id, email, password_hash from users where email = $1', [email]);
    if (r.rowCount === 0) {
      return NextResponse.json({ error: 'بيانات الدخول غير صحيحة' }, { status: 401 });
    }
    const ok = await bcrypt.compare(password, r.rows[0].password_hash);
    if (!ok) return NextResponse.json({ error: 'بيانات الدخول غير صحيحة' }, { status: 401 });
    await q('insert into records (kind, data) values ($1,$2)', [
      'audit',
      { actor: r.rows[0].email, action: 'LOGIN', entity: 'users', detail: 'sign-in', at: new Date().toISOString() },
    ]);
    const token = await signSession(r.rows[0]);
    const res = NextResponse.json({ ok: true, email: r.rows[0].email });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (e) {
    return NextResponse.json({ error: 'تعذر تسجيل الدخول: ' + e.message }, { status: 500 });
  }
}
