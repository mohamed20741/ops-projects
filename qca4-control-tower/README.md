# QCA4 · Dark Store Operations Control Tower

Operations control tower for a dark store, plus the weekly STORE KPI scorecard.

- Operational side: overview, Late Slam, recruitment & manpower, rack safety, expiry control, corrective actions, audit log, branch directory. Arabic RTL first with an English toggle, CSV export, print, phone-friendly.
- Scored side: the seven KPIs from the STORE KPIs sheet (target, baseline, weight at target, weight at baseline) scored per week out of 55, with 33 as the baseline floor.

Stack: Next.js (App Router), Postgres (Neon), cookie session with a single user, pg.

## Layout

- public/app.html — the control tower UI (his page, wired to the API instead of localStorage).
- app/api/data — all records for the signed-in user.
- app/api/records — create / update / delete one record (kind = late | staff | racks | expiry | actions | branches).
- app/api/kpi — weekly KPI actuals, upsert by week start (Sunday).
- lib/kpi.js — the seven KPI specs and the scoring function.
- lib/schema.js — tables and first-run seed.

## Environment

- DATABASE_URL — Postgres connection string
- AUTH_SECRET — signs the session cookie
- SEED_EMAIL / SEED_PASSWORD — the single login created on first run

## Scoring

points = weightAtBaseline + (weightAtTarget - weightAtBaseline) x progress, where progress is the position of the actual between baseline and target, clamped to 0..1. Target weights total 55, baseline weights total 33.
