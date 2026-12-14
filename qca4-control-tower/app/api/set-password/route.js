import { NextResponse } from 'next/server';
import crypto from 'crypto';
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
    const token = String(body.token || '');
    const password = String(body.password || '');
    if (!token || password.length < 8) {
      return NextResponse.json({ error: 'الرابط غير صالح أو كلمة المرور قصيرة' }, { status: 400 });
    }
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const t = await q("select value from app_meta where key = 'setup_token'");
    if (t.rowCount === 0 || t.rows[0].value !== hash) {
      return NextResponse.json({ error: 'هذا الرابط لم يعد صالحاً' }, { status: 400 });
    }
    const email = (process.env.SEED_EMAIL || 'mohamed20741@gmail.com').toLowerCase();
    const pwHash = await bcrypt.hash(password, 10);
    const u = await q('update users set password_hash = $1 where email = $2 returning id, email', [pwHash, email]);
    if (u.rowCount === 0) return NextResponse.json({ error: 'لا يوجد مستخدم' }, { status: 500 });
    await q("delete from app_meta where key = 'setup_token'");
    await q('insert into records (kind, data) values ($1,$2)', [
      'audit',
      { actor: email, action: 'PASSWORD SET', entity: 'users', detail: 'first sign-in setup', at: new Date().toISOString() },
    ]);
    const session = await signSession(u.rows[0]);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, session, sessionCookieOptions());
    return res;
  } catch (e) {
    return NextResponse.json({ error: 'تعذر حفظ كلمة المرور: ' + e.message }, { status: 500 });
  }
}
