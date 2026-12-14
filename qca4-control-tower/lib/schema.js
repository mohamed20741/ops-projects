import bcrypt from 'bcryptjs';
import { q } from './db';

let ready = null;

const DDL = `
create table if not exists users (
  id bigserial primary key,
  email text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists records (
  id bigserial primary key,
  kind text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists records_kind_idx on records (kind, id);
create table if not exists kpi_weeks (
  week_start date primary key,
  week_no int,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists app_meta (
  key text primary key,
  value text
);
`;

const DEMO = {
  late: [
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Morning', total: 98, late: 3, cause: 'Peak volume / ضغط الطلبات', owner: 'Operations', notes: 'Demo record' },
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Night', total: 120, late: 2, cause: 'Location congestion', owner: 'Night TL', notes: 'Demo record' },
  ],
  staff: [
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Morning', required: 15, actual: 12, vacancies: 3, pipeline: 5, joined: 1, attrition: 0, owner: 'HR', notes: 'Demo record' },
    { date: null, branch: 'QCD5 – October Gardens', shift: 'Between', required: 12, actual: 11, vacancies: 1, pipeline: 3, joined: 0, attrition: 1, owner: 'HR', notes: 'Demo record' },
  ],
  racks: [
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Morning', location: 'A-03 / Rack 12', type: 'Tilted rack', severity: 'Critical', owner: 'Maintenance', due: null, status: 'Open', action: 'Isolate area and repair', notes: 'Demo record' },
    { date: null, branch: 'QCD5 – October Gardens', shift: 'Night', location: 'B-11 / Rack 04', type: 'Overloaded', severity: 'High', owner: 'Operations', due: null, status: 'In Progress', action: 'Redistribute stock', notes: 'Demo record' },
  ],
  expiry: [
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Morning', sku: 'ASIN-DEMO-01', product: 'Fresh dairy item', location: 'CH-02', expiry: null, qty: 12, owner: 'Inventory', status: 'Quarantine', action: 'Validate batch and isolate', notes: 'Demo record' },
    { date: null, branch: 'QCD5 – October Gardens', shift: 'Between', sku: 'SKU-DEMO-02', product: 'Packaged grocery', location: 'A-09', expiry: null, qty: 24, owner: 'Inventory', status: 'Review', action: 'FEFO review', notes: 'Demo record' },
  ],
  actions: [
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Morning', source: 'Rack Safety', issue: 'Tilted rack A-03', severity: 'Critical', root: 'Rack instability', capa: 'Block location, unload safely and repair rack', owner: 'Maintenance', due: null, progress: 20, status: 'Open', evidence: '', notes: 'Demo record' },
    { date: null, branch: 'QCA4 – Sheikh Zayed', shift: 'Night', source: 'Late Slam', issue: 'Late orders during peak', severity: 'High', root: 'Insufficient pick capacity', capa: 'Rebalance HC and monitor hourly TPH', owner: 'Operations', due: null, progress: 50, status: 'In Progress', evidence: '', notes: 'Demo record' },
  ],
  branches: [
    { name: 'QCA4 – Sheikh Zayed' },
    { name: 'QCD5 – October Gardens' },
  ],
};

async function init() {
  await q(DDL);

  const seeded = await q("select value from app_meta where key = 'seeded'");
  if (seeded.rowCount === 0) {
    const email = (process.env.SEED_EMAIL || 'mohamed20741@gmail.com').toLowerCase();
    const pw = process.env.SEED_PASSWORD || '';
    const existing = await q('select id from users where email = $1', [email]);
    if (existing.rowCount === 0 && pw) {
      const hash = await bcrypt.hash(pw, 10);
      await q('insert into users (email, password_hash) values ($1,$2)', [email, hash]);
    }
    for (const [kind, rows] of Object.entries(DEMO)) {
      for (const r of rows) {
        const payload = { ...r };
        if (!payload.date) payload.date = new Date().toISOString().slice(0, 10);
        if (kind === 'expiry') {
          payload.expiry = new Date(Date.now() + (payload.sku === 'ASIN-DEMO-01' ? 5 : 22) * 86400000).toISOString().slice(0, 10);
        }
        if (kind === 'racks' || kind === 'actions') payload.due = payload.date;
        await q('insert into records (kind, data) values ($1,$2)', [kind === 'branches' ? 'branches' : kind, payload]);
      }
    }
    await q("insert into app_meta (key, value) values ('seeded', now()::text) on conflict (key) do nothing");
  }
}

export function ensureSchema() {
  if (!ready) {
    ready = init().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
