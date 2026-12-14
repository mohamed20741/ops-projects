import { NextResponse } from 'next/server';
import { q } from '../../../lib/db';
import { ensureSchema } from '../../../lib/schema';
import { currentUser } from '../../../lib/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await ensureSchema();
  const rows = await q('select id, kind, data, created_at from records order by id');
  const out = { late: [], staff: [], racks: [], expiry: [], actions: [], branches: [], audit: [] };
  for (const r of rows.rows) {
    const bucket = out[r.kind] || (out[r.kind] = []);
    const item = { ...r.data, id: Number(r.id) };
    if (r.kind === 'audit') item.at = new Date(r.created_at).toLocaleString('en-GB');
    bucket.push(item);
  }
  const weeks = await q("select to_char(week_start, 'YYYY-MM-DD') as week_start, week_no, payload from kpi_weeks order by week_start");
  out.kpiWeeks = weeks.rows.map((w) => ({
    week_start: w.week_start,
    week_no: w.week_no,
    ...w.payload,
  }));
  out.user = { email: user.email };
  return NextResponse.json(out);
}
