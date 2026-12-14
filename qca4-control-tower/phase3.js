/* ==========================================================================
   Phase 3 — server persistence (Postgres), login session, and the weekly
   STORE KPI scorecard. Replaces the localStorage demo layer.
   ========================================================================== */

/* Western digits everywhere: Arabic-Indic ٠ and ٥ read as blanks/circles at phone size. */
fmt = function (n) {
  const v = Number(n || 0);
  return (isFinite(v) ? v : 0).toLocaleString('en-US', { maximumFractionDigits: 1 });
};

let kpiWeeks = [];
let kpiSel = null;
let branchIds = {};
let currentUserEmail = '';
let auditLogServer = [];

async function apiGet(url) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (r.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
  if (!r.ok) throw new Error('request failed (' + r.status + ')');
  return r.json();
}
async function apiSend(method, url, body) {
  const r = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || 'request failed (' + r.status + ')');
  }
  return r.json().catch(() => ({}));
}

/* ---- STORE KPI spec: objective / target / baseline / weight at target /
   weight at baseline, exactly as the sheet states them. ------------------ */
const KPI_SPECS = [
  { key: 'late', ar: 'Late Slams %', en: 'Late Slams %', unit: '%', target: 0.005, baseline: 0.015, wTarget: 10, wBase: 5, dir: 'lower', source: 'RAW_QS_Late_Slams_Go — late orders ÷ outbound orders' },
  { key: 'ibTph', ar: 'TBH لكل إنباند', en: 'TBH per Inbound', unit: 'uph', target: 140, baseline: 126, wTarget: 7.5, wBase: 5, dir: 'higher', source: 'RAW_QS_Inbound_Stow — inbound units ÷ hours' },
  { key: 'pickTph', ar: 'Throughput لكل ساعة بيك', en: 'Throughput per picking hour', unit: 'uph', target: 170, baseline: 144, wTarget: 7.5, wBase: 2.5, dir: 'higher', source: 'RAW_TPH — outbound units ÷ hours' },
  { key: 'skips', ar: 'Skips DPMO', en: 'Skips DPMO', unit: 'dpmo', target: 300, baseline: 500, wTarget: 5, wBase: 2.5, dir: 'lower', source: 'RAW_QS_Skips_Shorts — skips ÷ orders × 1M' },
  { key: 'shorts', ar: 'Shorts DPMO', en: 'Shorts DPMO', unit: 'dpmo', target: 300, baseline: 500, wTarget: 5, wBase: 2.5, dir: 'lower', source: 'RAW_QS_Skips_Shorts — shorts ÷ orders × 1M' },
  { key: 'irdr', ar: 'IRDR', en: 'IRDR', unit: 'dpmo', target: 4500, baseline: 15000, wTarget: 10, wBase: 8, dir: 'lower', source: 'RAW_QS_IRDR_DPMO' },
  { key: 'utr', ar: 'UTR Concessions %', en: 'UTR Concessions %', unit: '%', target: 0.005, baseline: 0.0065, wTarget: 10, wBase: 8, dir: 'lower', source: 'Concessions workbook / QCA4 — 2-week reporting lag' },
];
const KPI_MAX = KPI_SPECS.reduce((s, k) => s + k.wTarget, 0);
const KPI_FLOOR = KPI_SPECS.reduce((s, k) => s + k.wBase, 0);

function kpiScore(spec, actual) {
  if (actual === null || actual === undefined || actual === '' || !isFinite(Number(actual))) {
    return { points: null, ratio: null, status: 'unmeasured' };
  }
  const a = Number(actual);
  const span = spec.dir === 'lower' ? spec.baseline - spec.target : spec.target - spec.baseline;
  const progress = spec.dir === 'lower' ? (spec.baseline - a) / span : (a - spec.baseline) / span;
  const ratio = Math.max(0, Math.min(1, progress));
  const points = Math.round((spec.wBase + ratio * (spec.wTarget - spec.wBase)) * 10) / 10;
  let status = 'between';
  if (ratio >= 1) status = 'target';
  else if (ratio <= 0) status = 'below';
  return { points, ratio, status };
}

function scoreWeekClient(payload) {
  const rows = KPI_SPECS.map((spec) => {
    const actual = payload ? payload[spec.key] : null;
    const s = kpiScore(spec, actual);
    return Object.assign({ spec, actual: actual === undefined ? null : actual }, s);
  });
  const earned = Math.round(rows.reduce((s, r) => s + (r.points || 0), 0) * 10) / 10;
  const available = Math.round(rows.filter((r) => r.points !== null).reduce((s, r) => s + r.spec.wTarget, 0) * 10) / 10;
  return { rows, earned, available, lost: Math.round((available - earned) * 10) / 10 };
}

function fmtKpi(spec, v, forTarget) {
  if (v === null || v === undefined || v === '' || !isFinite(Number(v))) return '—';
  const n = Number(v);
  if (spec.unit === '%') return (n * 100).toFixed(2) + '%';
  if (spec.unit === 'dpmo') return fmt(Math.round(n));
  return fmt(forTarget ? n : Math.round(n * 10) / 10);
}

/* ---- data layer ------------------------------------------------------- */
async function reloadAll() {
  const data = await apiGet('/api/data');
  db = {
    late: data.late || [],
    staff: data.staff || [],
    racks: data.racks || [],
    expiry: data.expiry || [],
    actions: data.actions || [],
  };
  branches = (data.branches || []).map((b) => b.name);
  branchIds = {};
  (data.branches || []).forEach((b) => { branchIds[b.name] = b.id; });
  auditLog = (data.audit || []).slice().reverse();
  kpiWeeks = (data.kpiWeeks || []).slice().sort((a, b) => (a.week_start < b.week_start ? -1 : 1));
  currentUserEmail = (data.user || {}).email || '';
  if (!kpiSel || !kpiWeeks.some((w) => w.week_start === kpiSel)) {
    kpiSel = kpiWeeks.length ? kpiWeeks[kpiWeeks.length - 1].week_start : null;
  }
}

/* ---- records: create / update / delete against the server ------------- */
function openForm(k, id) {
  if (!currentRole().edit) { toast(t('لا تملك صلاحية التعديل', 'Edit permission required')); return; }
  if (!['late', 'staff', 'racks', 'expiry', 'actions'].includes(k)) return;
  const old = id ? (db[k] || []).find((x) => x.id === id) : {};
  const f = fields(k);
  const html = '<div class="modal" onclick="if(event.target===this)closeModal()"><div class="dialog">'
    + '<h3>' + (id ? t('تعديل سجل', 'Edit record') : t('إضافة سجل جديد', 'Add new record')) + ' · ' + t(modules[k].ar, modules[k].en) + '</h3>'
    + '<form id="recordForm"><div class="formgrid">'
    + f.map(([key, label, type, opts]) => {
      const v = old[key] !== undefined && old[key] !== null ? old[key]
        : (key === 'date' ? today : key === 'branch' ? (branches[0] || '') : key === 'shift' ? 'Morning' : key === 'progress' ? 0 : '');
      const control = type === 'select'
        ? '<select name="' + key + '">' + String(opts).split('|').map((o) => '<option ' + (String(v) === o ? 'selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>'
        : type === 'textarea'
          ? '<textarea name="' + key + '" rows="2">' + esc(v) + '</textarea>'
          : '<input name="' + key + '" type="' + (type || 'text') + '" value="' + esc(v) + '" ' + (type === 'number' ? 'min="0"' : '') + '>';
      return '<label class="field ' + (type === 'textarea' ? 'full' : '') + '">' + esc(label) + control + '</label>';
    }).join('')
    + '</div><div class="dialogfoot">'
    + '<button type="button" class="ghost" onclick="closeModal()">' + t('إلغاء', 'Cancel') + '</button>'
    + '<button class="primary" type="submit">' + t('حفظ السجل', 'Save record') + '</button>'
    + '</div></form></div></div>';
  document.getElementById('modalRoot').innerHTML = html;
  document.getElementById('recordForm').onsubmit = async function (e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    f.forEach(([key, , type]) => { if (type === 'number') data[key] = Number(data[key] || 0); });
    if (k === 'late' && Number(data.late) > Number(data.total)) {
      toast(t('الطلبات المتأخرة لا يمكن أن تتجاوز إجمالي الطلبات', 'Late orders cannot exceed total orders'));
      return;
    }
    try {
      if (id) await apiSend('PUT', '/api/records', { kind: k, id: id, data: data });
      else await apiSend('POST', '/api/records', { kind: k, data: data });
      closeModal();
      await reloadAll();
      render();
      toast(t('تم حفظ السجل', 'Record saved'));
    } catch (err) {
      toast(t('تعذر الحفظ', 'Save failed') + ': ' + err.message);
    }
  };
}

async function del(k, id) {
  if (!currentRole().del) { toast(t('لا تملك صلاحية الحذف', 'Delete permission required')); return; }
  if (!confirm(t('هل أنت متأكد من حذف هذا السجل؟', 'Delete this record?'))) return;
  try {
    await apiSend('DELETE', '/api/records?kind=' + encodeURIComponent(k) + '&id=' + encodeURIComponent(id));
    await reloadAll();
    render();
    toast(t('تم حذف السجل', 'Record deleted'));
  } catch (err) {
    toast(t('تعذر الحذف', 'Delete failed') + ': ' + err.message);
  }
}

/* ---- branches against the server -------------------------------------- */
function branchesView() {
  return '<div class="section"><div><h2>' + t('إدارة الفروع', 'Branch Directory') + '</h2><p>'
    + t('إضافة فروع لتظهر في الفلاتر ونماذج الإدخال', 'Add branches for filters and entry forms')
    + '</p></div></div><div class="card"><form id="branchForm2" class="actions"><input id="branchName2" required placeholder="Branch name / اسم الفرع">'
    + '<button class="primary">＋ ' + t('إضافة فرع', 'Add branch') + '</button></form>'
    + '<div class="risklist" style="margin-top:15px">'
    + branches.map((b) => '<div class="risk"><span>' + esc(b) + '</span><button class="rowbtn" onclick="removeBranch2(\'' + esc(b).replace(/'/g, '&#39;') + '\')">' + t('حذف', 'Remove') + '</button></div>').join('')
    + '</div></div>';
}

async function removeBranch2(name) {
  if (!currentRole().del) { toast(t('لا تملك صلاحية الحذف', 'Delete permission required')); return; }
  if (!confirm(t('حذف الفرع من القائمة؟ السجلات القديمة لن تُحذف.', 'Remove branch from the list? Existing records remain.'))) return;
  try {
    if (branchIds[name]) await apiSend('DELETE', '/api/records?kind=branches&id=' + branchIds[name]);
    await reloadAll();
    refreshBranchOptions();
    render();
    toast(t('تم حذف الفرع', 'Branch removed'));
  } catch (err) { toast(err.message); }
}

document.addEventListener('submit', async function (e) {
  if (e.target.id !== 'branchForm2') return;
  e.preventDefault();
  const name = document.getElementById('branchName2').value.trim();
  if (!name) return;
  if (branches.some((x) => x.toLowerCase() === name.toLowerCase())) { toast(t('الفرع موجود بالفعل', 'Branch already exists')); return; }
  try {
    await apiSend('POST', '/api/records', { kind: 'branches', data: { name: name } });
    await reloadAll();
    refreshBranchOptions();
    render();
    toast(t('تمت إضافة الفرع', 'Branch added'));
  } catch (err) { toast(err.message); }
});

/* ---- scorecard -------------------------------------------------------- */
function weekLabel(w) {
  if (!w) return '';
  const start = new Date(w.week_start + 'T00:00:00');
  const end = new Date(start.getTime() + 6 * 86400000);
  const opt = { day: 'numeric', month: 'short' };
  const range = start.toLocaleDateString('en-GB', opt) + ' – ' + end.toLocaleDateString('en-GB', opt);
  return (w.week_no ? 'W' + w.week_no + ' · ' : '') + range;
}

function scorecardView() {
  if (!kpiWeeks.length) {
    return '<div class="card"><h3 class="small">' + t('لا توجد أسابيع مسجلة بعد', 'No weeks recorded yet') + '</h3>'
      + '<p class="small muted">' + t('أضف أرقام أول أسبوع لبدء التقييم.', 'Add the first week of actuals to start scoring.') + '</p>'
      + '<button class="primary" onclick="openKpiForm()">＋ ' + t('إضافة أسبوع', 'Add a week') + '</button></div>';
  }
  const w = kpiWeeks.find((x) => x.week_start === kpiSel) || kpiWeeks[kpiWeeks.length - 1];
  const prev = kpiWeeks[kpiWeeks.indexOf(w) - 1];
  const sc = scoreWeekClient(w);
  const prevSc = prev ? scoreWeekClient(prev) : null;
  const delta = prevSc ? Math.round((sc.earned - prevSc.earned) * 10) / 10 : null;
  const tone = (st) => st === 'target' ? 'good' : st === 'below' ? 'critical' : st === 'unmeasured' ? 'neutral' : 'warning';
  const statusText = (st) => st === 'target' ? t('على الهدف', 'At target') : st === 'below' ? t('تحت البيسلاين', 'Below baseline') : st === 'unmeasured' ? t('غير مقاس', 'Not measured') : t('بين البيسلاين والهدف', 'Between baseline and target');

  const rows = sc.rows.map((r) => {
    const gap = (r.actual === null || !isFinite(Number(r.actual)))
      ? '—'
      : fmtKpi(r.spec, Number(r.actual) - r.spec.target);
    const barPct = r.ratio === null ? 0 : Math.round(r.ratio * 100);
    return '<tr>'
      + '<td><b>' + esc(t(r.spec.ar, r.spec.en)) + '</b><div style="font-size:10px;color:var(--muted)">' + esc(r.spec.source) + '</div></td>'
      + '<td class="num"><b>' + fmtKpi(r.spec, r.actual) + '</b></td>'
      + '<td class="num">' + fmtKpi(r.spec, r.spec.target, true) + '</td>'
      + '<td class="num">' + fmtKpi(r.spec, r.spec.baseline, true) + '</td>'
      + '<td class="num">' + fmt(r.spec.wTarget) + ' / ' + fmt(r.spec.wBase) + '</td>'
      + '<td class="num"><span class="pill ' + tone(r.status) + '">' + (r.points === null ? '—' : fmt(r.points)) + ' / ' + fmt(r.spec.wTarget) + '</span></td>'
      + '<td style="min-width:130px"><div class="track"><div class="fill" style="width:' + barPct + '%;background:' + (r.status === 'target' ? 'var(--green)' : r.status === 'below' ? 'var(--red)' : 'var(--orange)') + '"></div></div></td>'
      + '<td class="num">' + gap + '</td>'
      + '</tr>';
  }).join('');

  const history = kpiWeeks.slice().reverse().map((h) => {
    const s = scoreWeekClient(h);
    return '<tr><td>' + esc(weekLabel(h)) + '</td><td class="num"><b>' + fmt(s.earned) + '</b> / ' + fmt(KPI_MAX) + '</td>'
      + '<td class="num">' + fmt(s.lost) + '</td>'
      + (function(){ const ratio = s.available ? s.earned / s.available : 0; const floorRatio = KPI_FLOOR / KPI_MAX;
          const cls = ratio >= 0.8 ? 'good' : ratio >= floorRatio ? 'warning' : 'critical';
          const txt = ratio >= 0.8 ? t('قوي', 'Strong') : ratio >= floorRatio ? t('فوق البيسلاين', 'Above baseline') : t('تحت البيسلاين', 'Below baseline');
          return '<td><span class="pill ' + cls + '">' + txt + '</span></td></tr>'; })();
  }).join('');

  const options = kpiWeeks.slice().reverse().map((h) =>
    '<option value="' + h.week_start + '" ' + (h.week_start === w.week_start ? 'selected' : '') + '>' + esc(weekLabel(h)) + '</option>').join('');

  return '<div class="section"><div><h2>' + t('بطاقة الأداء الأسبوعية', 'Weekly KPI scorecard') + '</h2>'
    + '<p>' + t('سبعة مؤشرات، كل مؤشر له هدف وبيسلاين ووزن — النتيجة من 55', 'Seven KPIs, each with a target, a baseline and a weight — scored out of 55') + '</p></div>'
    + '<div class="actions"><select onchange="kpiSel=this.value;render()">' + options + '</select>'
    + '<button class="ghost" onclick="exportKpiCSV()">⇩ CSV</button>'
    + '<button class="primary" onclick="openKpiForm()">＋ ' + t('إدخال / تعديل الأسبوع', 'Enter / edit week') + '</button></div></div>'

    + '<div class="grid">'
    + '<div class="card"><div class="kpi"><div><div class="label">' + t('النتيجة (من 55)', 'Score (of 55)') + '</div>'
    + '<div class="num" style="color:' + ((sc.available ? sc.earned / sc.available : 0) >= 0.8 ? 'var(--green)' : (sc.available ? sc.earned / sc.available : 0) >= KPI_FLOOR / KPI_MAX ? 'var(--amber)' : 'var(--red)') + '">' + fmt(sc.earned) + '<span style="font-size:15px;color:var(--muted)"> / ' + fmt(KPI_MAX) + '</span></div>'
    + '<div class="sub">' + esc(weekLabel(w)) + '</div>'
    + '<div class="sub" style="margin-top:6px;color:var(--ink);font-weight:700">' + fmt(sc.earned) + ' / ' + fmt(sc.available) + ' ' + t('من النقاط المقاسة', 'of the measured points') + '</div>'
    + (KPI_MAX - sc.available > 0
        ? '<div class="sub" style="color:#B54708;font-weight:700">' + fmt(KPI_MAX - sc.available) + ' ' + t('غير مقاسة', 'not measured') + ' (' + sc.rows.filter(function(r){return r.points === null;}).length + ' ' + t('مؤشرات', 'KPIs') + ')</div>'
        : '')
    + '</div><div class="bubble">◉</div></div></div>'
    + '<div class="card"><div class="kpi"><div><div class="label">' + t('أرضية البيسلاين', 'Baseline floor') + '</div><div class="num">' + fmt(KPI_FLOOR) + '</div>'
    + '<div class="sub">' + t('كل المؤشرات عند البيسلاين', 'All seven at baseline') + '</div></div><div class="bubble">▤</div></div></div>'
    + '<div class="card"><div class="kpi"><div><div class="label">' + t('نقاط مفقودة', 'Points lost') + '</div><div class="num" style="color:' + (sc.lost > 0 ? 'var(--red)' : 'var(--green)') + '">' + fmt(sc.lost) + '</div>'
    + '<div class="sub">' + (KPI_MAX - sc.available > 0 ? '+' + fmt(KPI_MAX - sc.available) + ' ' + t('غير مقاس', 'not measured') : t('عن سقف 55', 'against the 55 ceiling')) + '</div></div><div class="bubble">▼</div></div></div>'
    + '<div class="card"><div class="kpi"><div><div class="label">' + t('مقارنة بالأسبوع السابق', 'Week over week') + '</div>'
    + '<div class="num" style="color:' + (delta === null ? 'var(--muted)' : delta >= 0 ? 'var(--green)' : 'var(--red)') + '">' + (delta === null ? '—' : (delta >= 0 ? '+' : '') + fmt(delta)) + '</div>'
    + '<div class="sub">' + (prev ? esc(weekLabel(prev)) : t('لا يوجد أسبوع سابق', 'No earlier week')) + '</div></div><div class="bubble">◷</div></div></div>'
    + '</div>'

    + '<div class="section"><div><h2>' + t('المؤشرات مقابل الهدف والبيسلاين', 'KPIs against target and baseline') + '</h2>'
    + '<p>' + t('الوزن: عند الهدف / عند البيسلاين', 'Weight shown as at target / at baseline') + '</p></div></div>'
    + '<div class="tablewrap kpiTableWrap"><table class="kpiTable"><thead><tr>'
    + '<th>' + t('المؤشر', 'KPI') + '</th><th class="num">' + t('الفعلي', 'Actual') + '</th><th class="num">' + t('الهدف', 'Target') + '</th>'
    + '<th class="num">' + t('البيسلاين', 'Baseline') + '</th><th class="num">' + t('الوزن', 'Weight') + '</th>'
    + '<th class="num">' + t('النقاط', 'Points') + '</th><th>' + t('التقدم', 'Progress') + '</th><th class="num">' + t('الفارق عن الهدف', 'Gap to target') + '</th>'
    + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<div class="kpiMobile">' + sc.rows.map(function(r){
        const st = r.status;
        const pillCls = st === 'target' ? 'good' : st === 'below' ? 'critical' : st === 'unmeasured' ? 'neutral' : 'warning';
        const pts = r.points === null ? '—' : fmt(r.points) + ' / ' + fmt(r.spec.wTarget);
        const gapV = (r.actual === null || !isFinite(Number(r.actual))) ? '—' : fmtKpi(r.spec, Number(r.actual) - r.spec.target);
        const barPct2 = r.ratio === null ? 0 : Math.round(r.ratio * 100);
        const barCol = st === 'target' ? 'var(--green)' : st === 'below' ? 'var(--red)' : 'var(--orange)';
        const line = function(ar, en, val){
          return '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:3px 0">'
            + '<span style="font-size:11px;color:var(--muted)">' + esc(t(ar, en)) + '</span>'
            + '<span dir="ltr" style="font-size:13px;font-weight:700">' + val + '</span></div>';
        };
        return '<div style="border:1px solid var(--line);border-radius:12px;padding:11px 12px;background:#fff;overflow:hidden">'
          + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">'
          + '<b style="font-size:13px">' + esc(t(r.spec.ar, r.spec.en)) + '</b>'
          + '<span class="pill ' + pillCls + '">' + pts + '</span></div>'
          + line('الفعلي', 'Actual', fmtKpi(r.spec, r.actual))
          + line('الهدف', 'Target', fmtKpi(r.spec, r.spec.target, true))
          + line('البيسلاين', 'Baseline', fmtKpi(r.spec, r.spec.baseline, true))
          + line('الفارق عن الهدف', 'Gap to target', gapV)
          + '<div class="track" style="margin-top:8px"><div class="fill" style="width:' + barPct2 + '%;background:' + barCol + '"></div></div>'
          + '</div>';
      }).join('') + '</div>'

    + '<div class="section"><div><h2>' + t('سجل الأسابيع', 'Week history') + '</h2><p>' + t('النتيجة الكلية لكل أسبوع مسجل', 'Total score for each recorded week') + '</p></div></div>'
    + '<div class="tablewrap histTableWrap"><table><thead><tr><th>' + t('الأسبوع', 'Week') + '</th><th class="num">' + t('النتيجة', 'Score') + '</th><th class="num">' + t('المفقود', 'Lost') + '</th><th>' + t('الحالة', 'Status') + '</th></tr></thead><tbody>' + history + '</tbody></table></div>'
    + '<div class="histMobile">' + kpiWeeks.slice().reverse().map(function(h){
        const hs = scoreWeekClient(h);
        const ratio = hs.available ? hs.earned / hs.available : 0;
        const floorRatio = KPI_FLOOR / KPI_MAX;
        const cls = ratio >= 0.8 ? 'good' : ratio >= floorRatio ? 'warning' : 'critical';
        const txt = ratio >= 0.8 ? t('قوي', 'Strong') : ratio >= floorRatio ? t('فوق البيسلاين', 'Above baseline') : t('تحت البيسلاين', 'Below baseline');
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--line);border-radius:10px;padding:10px 11px;background:#fff">'
          + '<span style="font-size:12px">' + esc(weekLabel(h)) + '</span>'
          + '<span dir="ltr" style="font-size:12.5px"><b>' + fmt(hs.earned) + '</b> / ' + fmt(KPI_MAX) + '</span>'
          + '<span class="pill ' + cls + '">' + txt + '</span></div>';
      }).join('') + '</div>'

    + '<p class="small muted" style="margin-top:12px">'
    + t('الهدف والبيسلاين والوزن مأخوذة من ورقة STORE KPIs. النتيجة = وزن البيسلاين + (الفرق بين الوزنين × نسبة التقدم بين البيسلاين والهدف)، بحد أدنى صفر وحد أقصى وزن الهدف. مجموع أوزان الأهداف 55 وأوزان البيسلاين 33.',
        'Target, baseline and weight come from the STORE KPIs sheet. Points = baseline weight + (weight difference × progress between baseline and target), floored at 0 and capped at the target weight. Target weights total 55, baseline weights total 33.')
    + '</p>'
    + '<p class="small muted">'
    + t('UTR يُقرأ من ملف الكونسيشنز بتأخير أسبوعين، فأسبوع UTR يعكس فترة أقدم من باقي المؤشرات. وTBH لكل إنباند وThroughput لكل ساعة بيك يستخدمان أهداف الورقة (140/126 و170/144) وليس أهداف الإيميل الأسبوعي (80 و140).',
        'UTR is read from the concessions workbook with a two-week lag, so its week reflects an older period than the other six. TBH per Inbound and Throughput per picking hour use the sheet targets (140/126 and 170/144), not the weekly email figures (80 and 140).')
    + '</p>';
}

function openKpiForm() {
  const w = kpiWeeks.find((x) => x.week_start === kpiSel) || { week_start: today, week_no: '', };
  const field = (s) => {
    const v = w[s.key] === null || w[s.key] === undefined ? '' : w[s.key];
    return '<label class="field">' + esc(t(s.ar, s.en)) + ' <span style="color:var(--muted)">(' + s.unit + ')</span>'
      + '<input name="' + s.key + '" type="number" step="any" value="' + esc(v) + '"></label>';
  };
  const html = '<div class="modal" onclick="if(event.target===this)closeModal()"><div class="dialog"><h3>'
    + t('إدخال أرقام الأسبوع', 'Weekly KPI actuals') + '</h3>'
    + '<form id="kpiForm"><div class="formgrid">'
    + '<label class="field">' + t('أول يوم في الأسبوع (الأحد)', 'Week start (Sunday)') + '<input name="week_start" type="date" value="' + esc(w.week_start || today) + '" required></label>'
    + '<label class="field">' + t('رقم الأسبوع', 'Week number') + '<input name="week_no" type="number" value="' + esc(w.week_no || '') + '"></label>'
    + KPI_SPECS.map(field).join('')
    + '<label class="field full">' + t('ملاحظات', 'Notes') + '<textarea name="notes" rows="2">' + esc(w.notes || '') + '</textarea></label>'
    + '</div><p class="small muted">' + t('اترك المؤشر فارغاً إذا لم يكن مقاساً — سيظهر غير مقاس بدل صفر.', 'Leave a KPI empty if it was not measured — it shows as not measured instead of zero.') + '</p>'
    + '<div class="dialogfoot"><button type="button" class="ghost" onclick="closeModal()">' + t('إلغاء', 'Cancel') + '</button>'
    + '<button class="primary" type="submit">' + t('حفظ الأسبوع', 'Save week') + '</button></div></form></div></div>';
  document.getElementById('modalRoot').innerHTML = html;
  document.getElementById('kpiForm').onsubmit = async function (e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {};
    KPI_SPECS.forEach((s) => { const v = fd.get(s.key); payload[s.key] = v === '' ? null : Number(v); });
    payload.notes = fd.get('notes') || '';
    try {
      await apiSend('POST', '/api/kpi', { week_start: fd.get('week_start'), week_no: Number(fd.get('week_no')) || null, payload: payload });
      closeModal();
      await reloadAll();
      kpiSel = fd.get('week_start');
      render();
      toast(t('تم حفظ الأسبوع', 'Week saved'));
    } catch (err) { toast(t('تعذر الحفظ', 'Save failed') + ': ' + err.message); }
  };
}

function exportKpiCSV() {
  const head = ['week', 'week_start', 'score', 'of', 'points_lost'].concat(KPI_SPECS.map((s) => s.key + '_actual')).concat(KPI_SPECS.map((s) => s.key + '_points'));
  const lines = [head.join(',')];
  kpiWeeks.forEach((w) => {
    const s = scoreWeekClient(w);
    const row = [w.week_no || '', w.week_start, s.earned, KPI_MAX, s.lost]
      .concat(s.rows.map((r) => (r.actual === null ? '' : r.actual)))
      .concat(s.rows.map((r) => (r.points === null ? '' : r.points)));
    lines.push(row.map((v) => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"').join(','));
  });
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'qca4-kpi-scorecard.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---- module wiring ---------------------------------------------------- */
(function wireModules() {
  const defs = {
    dashboard: { ar: 'لوحة التحكم', en: 'Overview', icon: '▦' },
    scorecard: { ar: 'بطاقة الأداء', en: 'KPI Scorecard', icon: '◉' },
    late: { ar: 'Late Slam', en: 'Late Slam', icon: '◷' },
    staff: { ar: 'التوظيف والقوى العاملة', en: 'Recruitment & Manpower', icon: '♙' },
    racks: { ar: 'سلامة الراكات', en: 'Rack Safety', icon: '▤' },
    expiry: { ar: 'مخاطر الصلاحية', en: 'Expiry Control', icon: '⌛' },
    actions: { ar: 'الإجراءات التصحيحية', en: 'Corrective Actions', icon: '✓' },
    audit: { ar: 'سجل التدقيق', en: 'Audit Log', icon: '≡' },
    branches: { ar: 'إدارة الفروع', en: 'Branch Setup', icon: '⌂' },
  };
  Object.keys(modules).forEach((k) => { delete modules[k]; });
  Object.assign(modules, defs);
  Object.keys(roleDefs).forEach((r) => {
    if (!roleDefs[r].pages.includes('scorecard')) roleDefs[r].pages.splice(1, 0, 'scorecard');
  });

  const baseModuleView = moduleView;
  moduleView = function (k) {
    if (k === 'scorecard') return scorecardView();
    return baseModuleView(k);
  };
  const baseRender = render;
  render = function () {
    baseRender();
    const notice = document.getElementById('demoNotice');
    if (notice) {
      notice.textContent = t(
        'البيانات محفوظة في قاعدة بيانات على الخادم. الصلاحيات هنا واجهة فقط؛ الوصول محمي بتسجيل الدخول.',
        'Records are stored in the server database. Role profiles here are UI only; access is protected by the login.'
      );
    }
    const actions = document.querySelector('.top .actions');
    if (actions && !document.getElementById('logoutBtn')) {
      const b = document.createElement('button');
      b.id = 'logoutBtn';
      b.className = 'ghost';
      b.textContent = t('خروج', 'Sign out');
      b.onclick = async function () {
        await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
        location.href = '/login';
      };
      actions.appendChild(b);
    }
    const who = document.getElementById('whoami');
    if (who) who.textContent = currentUserEmail;
  };
})();

/* ---- boot ------------------------------------------------------------- */
(async function boot() {
  try {
    await reloadAll();
    refreshBranchOptions();
    render();
  } catch (err) {
    const v = document.getElementById('view');
    if (v) v.innerHTML = '<div class="card"><h3 class="small">' + esc(t('تعذر تحميل البيانات', 'Could not load data')) + '</h3><p class="small muted">' + esc(err.message) + '</p>'
      + '<button class="primary" onclick="location.reload()">' + esc(t('إعادة المحاولة', 'Retry')) + '</button></div>';
  }
})();
