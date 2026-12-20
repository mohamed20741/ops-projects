// Click counts for the tracked portfolio links. Open /go/stats?key=<STATS_KEY>
const crypto = require('crypto');

const TZ = 'Africa/Cairo';

async function neonQuery(query, params = []) {
  const conn = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!conn) throw new Error('no database connection string in environment');
  const host = new URL(conn).hostname;
  const res = await fetch('https://' + host + '/sql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': conn,
      'Neon-Raw-Text-Output': 'true',
      'Neon-Array-Mode': 'true',
    },
    body: JSON.stringify({ query, params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error('neon http ' + res.status + ': ' + text.slice(0, 400));
  const data = JSON.parse(text);
  return Array.isArray(data) ? data[0] : data;
}

function cols(result) {
  const fields = (result && result.fields) || [];
  const rows = (result && result.rows) || [];
  return rows.map((r) => {
    const o = {};
    fields.forEach((f, i) => (o[f.name] = r[i]));
    // the HTTP driver returns raw text: normalise the typed columns
    ['clicks', 'humans', 'visitors'].forEach((k) => {
      if (k in o) o[k] = Number(o[k] || 0);
    });
    if ('bot' in o) o.bot = o.bot === true || o.bot === 't' || o.bot === 'true';
    return o;
  });
}

function when(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return String(ts);
  return d.toLocaleString('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = async function handler(req, res) {
  const url = new URL(req.url, 'https://placeholder.invalid');
  const key = url.searchParams.get('key') || '';
  const expected = process.env.STATS_KEY || '';
  const ok = expected && key.length === expected.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(expected));

  if (!ok) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>401</h1><p>Add the key: /go/stats?key=…</p>');
    return;
  }

  let summary = [];
  let recent = [];
  let error = null;
  let reset = false;

  if (url.searchParams.get('reset') === '1' && url.searchParams.get('confirm') === 'yes') {
    try {
      await neonQuery('DELETE FROM link_clicks');
      reset = true;
    } catch (e) {
      error = (e && e.message) || String(e);
    }
  }
  try {
    summary = cols(
      await neonQuery(
        `SELECT channel,
                count(*)::int AS clicks,
                count(*) FILTER (WHERE NOT bot)::int AS humans,
                count(DISTINCT ip_hash) FILTER (WHERE NOT bot)::int AS visitors,
                max(ts) AS last_click
           FROM link_clicks
          GROUP BY channel
          ORDER BY humans DESC, clicks DESC`
      )
    );
    recent = cols(
      await neonQuery(
        `SELECT ts, channel, country, bot, left(coalesce(ua, ''), 80) AS ua
           FROM link_clicks
          ORDER BY ts DESC
          LIMIT 60`
      )
    );
  } catch (e) {
    error = (e && e.message) || String(e);
  }

  const totalHumans = summary.reduce((n, r) => n + Number(r.humans || 0), 0);
  const totalClicks = summary.reduce((n, r) => n + Number(r.clicks || 0), 0);

  if (url.searchParams.get('format') === 'json') {
    res.statusCode = error ? 500 : 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ ok: !error, error, reset, totals: { humans: totalHumans, clicks: totalClicks }, channels: summary, recent }, null, 2));
    return;
  }

  const rows = summary
    .map(
      (r) => `<tr>
        <td class="ch">/go/${esc(r.channel)}</td>
        <td class="num">${Number(r.humans || 0)}</td>
        <td class="num dim">${Number(r.clicks || 0)}</td>
        <td class="num dim">${Number(r.visitors || 0)}</td>
        <td class="dim">${esc(when(r.last_click))}</td>
      </tr>`
    )
    .join('');

  const recentRows = recent
    .map(
      (r) => `<tr>
        <td class="dim">${esc(when(r.ts))}</td>
        <td>/go/${esc(r.channel)}</td>
        <td>${esc(r.country || '')}</td>
        <td class="dim">${r.bot ? 'bot/preview' : 'person'}</td>
        <td class="ua">${esc(r.ua)}</td>
      </tr>`
    )
    .join('');

  res.statusCode = error ? 500 : 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Portfolio link clicks</title>
<style>
  :root{color-scheme:light dark}
  body{font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;padding:20px;max-width:900px}
  h1{font-size:20px;margin:0 0 4px}
  p.sub{margin:0 0 20px;opacity:.65;font-size:13px}
  table{border-collapse:collapse;width:100%;margin:0 0 26px}
  th,td{padding:7px 8px;border-bottom:1px solid rgba(128,128,128,.25);text-align:left;vertical-align:top}
  th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;opacity:.6}
  td.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
  .dim{opacity:.6}
  .ch{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .ua{font-size:11px;opacity:.55;word-break:break-word}
  .big{font-size:26px;font-weight:700}
  .err{background:#fee;color:#900;padding:10px;border-radius:6px;white-space:pre-wrap;font-size:12px}
</style></head><body>
<h1>Portfolio link clicks</h1>
${reset ? '<p class="sub"><b>Counts were just reset.</b></p>' : ''}
<p class="sub">Every hit on a <code>/go/…</code> link. Times shown in Cairo time. ${totalHumans} clicks from people, ${totalClicks} hits in total (bots and link previews included in the second number).</p>
${error ? `<div class="err">Could not read the database: ${esc(error)}</div>` : ''}
<table>
  <thead><tr><th>Link</th><th class="num">People</th><th class="num">All hits</th><th class="num">Visitors</th><th>Last click</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5" class="dim">No clicks yet.</td></tr>'}</tbody>
</table>
<h1 style="font-size:16px;margin-top:10px">Latest hits</h1>
<table>
  <thead><tr><th>When</th><th>Link</th><th>Country</th><th>Kind</th><th>Browser</th></tr></thead>
  <tbody>${recentRows || '<tr><td colspan="5" class="dim">Nothing yet.</td></tr>'}</tbody>
</table>
</body></html>`);
};
