// Tracked portfolio links: /go/<channel> records a click and redirects to the portfolio.
const crypto = require('crypto');

const TARGET = process.env.PORTFOLIO_TARGET || 'https://mohamed-elsayed-operations.vercel.app/';
const ALIASES = { li: 'linkedin', mail: 'email', mailto: 'email', resume: 'cv' };

// Link previewers and crawlers follow links too; they are recorded but flagged.
const BOT_RE = /bot[\b\/\s;)]|crawler|spider|facebookexternalhit|slackbot|telegrambot|whatsapp|discord|skype|linkedinbot|twitterbot|googlebot|bingbot|applebot|headlesschrome|phantomjs|curl\/|wget\/|python-requests|axios\/|go-http-client|okhttp|uptime|pingdom|semrush|ahrefs|safebrowsing|preview|validator|monitor/i;

const DDL = [
  `CREATE TABLE IF NOT EXISTS link_clicks (
     id bigserial PRIMARY KEY,
     ts timestamptz NOT NULL DEFAULT now(),
     channel text NOT NULL,
     country text,
     ua text,
     referer text,
     ip_hash text,
     bot boolean NOT NULL DEFAULT false
   )`,
  `CREATE INDEX IF NOT EXISTS link_clicks_channel_ts ON link_clicks (channel, ts DESC)`,
];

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
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('neon http unparsable: ' + text.slice(0, 200));
  }
  return Array.isArray(data) ? data[0] : data;
}

async function insertClick(row) {
  const sql = `INSERT INTO link_clicks (channel, country, ua, referer, ip_hash, bot)
               VALUES ($1, $2, $3, $4, $5, $6)`;
  const args = [row.channel, row.country, row.ua, row.referer, row.ipHash, row.bot];
  try {
    await neonQuery(sql, args);
  } catch (e) {
    const msg = String((e && e.message) || '');
    if (/42P01|does not exist/i.test(msg)) {
      for (const ddl of DDL) await neonQuery(ddl);
      await neonQuery(sql, args);
      return;
    }
    throw e;
  }
}

function ipHashOf(req) {
  const raw = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '')
    .split(',')[0]
    .trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw + '|' + (process.env.IP_SALT || 'portfolio-links')).digest('hex').slice(0, 16);
}

module.exports = async function handler(req, res) {
  const url = new URL(req.url, 'https://placeholder.invalid');
  let channel = String(url.searchParams.get('channel') || 'direct')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40) || 'direct';
  channel = ALIASES[channel] || channel;

  const ua = String(req.headers['user-agent'] || '').slice(0, 400);
  const row = {
    channel,
    ua: ua || null,
    country: String(req.headers['x-vercel-ip-country'] || '').slice(0, 4) || null,
    referer: String(req.headers.referer || req.headers.referrer || '').slice(0, 300) || null,
    ipHash: ipHashOf(req),
    bot: BOT_RE.test(ua),
  };

  const started = Date.now();
  let err = null;
  try {
    await Promise.race([
      insertClick(row),
      new Promise((_, reject) => setTimeout(() => reject(new Error('insert timeout after 2500ms')), 2500)),
    ]);
  } catch (e) {
    err = (e && e.message) || String(e);
    console.error('link click not recorded:', err);
  }

  const statsKey = process.env.STATS_KEY || '';
  const debugKey = url.searchParams.get('key') || '';
  const debug = debugKey && statsKey && debugKey === statsKey && url.searchParams.get('debug') === '1';
  if (debug) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ ok: !err, error: err, ms: Date.now() - started, row }, null, 2));
    return;
  }

  res.statusCode = 302;
  res.setHeader('Location', TARGET);
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end();
};
