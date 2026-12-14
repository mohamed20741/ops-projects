import { NextResponse } from 'next/server';
import { q } from '../../../lib/db';
import { ensureSchema } from '../../../lib/schema';
import { currentUser } from '../../../lib/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS = ['late', 'staff', 'racks', 'expiry', 'actions', 'branches', 'audit'];

function clean(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (k === 'id') continue;
    out[k] = v;
  }
  return out;
}

async function audit(actor, action, entity, detail) {
  await q('insert into records (kind, data) values ($1,$2)', [
    'audit',
    { actor, action, entity, detail, at: new Date().toISOString() },
  ]);
}

export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind || '');
  if (!KINDS.includes(kind)) return NextResponse.json({ error: 'bad kind' }, { status: 400 });
  const r = await q('insert into records (kind, data) values ($1,$2) returning id', [kind, clean(body.data)]);
  await audit(user.email, 'CREATE', kind, '#' + r.rows[0].id);
  return NextResponse.json({ ok: true, id: Number(r.rows[0].id) });
}

export async function PUT(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind || '');
  const id = Number(body.id || 0);
  if (!KINDS.includes(kind) || !id) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  await q('update records set data = $1, updated_at = now() where id = $2 and kind = $3', [clean(body.data), id, kind]);
  await audit(user.email, 'UPDATE', kind, '#' + id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const url = new URL(req.url);
  const id = Number(url.searchParams.get('id') || 0);
  const kind = String(url.searchParams.get('kind') || '');
  if (!id || !KINDS.includes(kind)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  await q('delete from records where id = $1 and kind = $2', [id, kind]);
  await audit(user.email, 'DELETE', kind, '#' + id);
  return NextResponse.json({ ok: true });
}
