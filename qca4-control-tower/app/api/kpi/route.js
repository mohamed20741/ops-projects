import { NextResponse } from 'next/server';
import { q } from '../../../lib/db';
import { ensureSchema } from '../../../lib/schema';
import { currentUser } from '../../../lib/guard';
import { KPI_SPECS, scoreWeek } from '../../../lib/kpi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const r = await q("select to_char(week_start, 'YYYY-MM-DD') as week_start, week_no, payload from kpi_weeks order by week_start");
  const weeks = r.rows.map((w) => ({
    week_start: w.week_start,
    week_no: w.week_no,
    payload: w.payload,
    score: scoreWeek(w.payload),
  }));
  return NextResponse.json({ specs: KPI_SPECS, weeks });
}

export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const weekStart = String(body.week_start || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    return NextResponse.json({ error: 'week_start must be YYYY-MM-DD' }, { status: 400 });
  }
  const payload = {};
  for (const s of KPI_SPECS) {
    const v = body.payload ? body.payload[s.key] : undefined;
    payload[s.key] = v === '' || v === null || v === undefined ? null : Number(v);
  }
  payload.notes = body.payload && body.payload.notes ? String(body.payload.notes) : '';
  await q(
    'insert into kpi_weeks (week_start, week_no, payload) values ($1,$2,$3) on conflict (week_start) do update set week_no = excluded.week_no, payload = excluded.payload, updated_at = now()',
    [weekStart, Number(body.week_no) || null, payload]
  );
  await q('insert into records (kind, data) values ($1,$2)', [
    'audit',
    { actor: user.email, action: 'KPI WEEK', entity: 'kpi_weeks', detail: weekStart, at: new Date().toISOString() },
  ]);
  return NextResponse.json({ ok: true });
}
